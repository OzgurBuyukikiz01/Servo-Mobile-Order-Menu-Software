"""Servo yazıcı köprüsü: kafenin ağında çalışır, sunucudaki fiş kuyruğunu ağ yazıcısına basar.

Kurulum: docs/YAZICI.md. Kullanım: python kopru.py [--ayar ayar.ini] [--bir-kez | --deneme]
Anahtar hiçbir zaman yazdırılmaz.
"""
import argparse
import configparser
import ipaddress
import json
import logging
import logging.handlers
import os
import secrets
import socket
import ssl
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

import fis

ZAMAN_ASIMI = 10
EN_COK_BEKLEME = 60
# yazıcıya kâğıt durumu sorusu (DLE EOT 4); yanıttaki bu bitler "kâğıt bitti" demektir
KAGIT_SORUSU = b'\x10\x04\x04'
KAGIT_YOK = 0x60
# yanıt bu sürede gelmezse yazıcı "soruyu bilmiyor" sayılır; bundan da yavaş bir yazıcı ondan ayırt edilemez
KAGIT_BEKLEME = 5
log = logging.getLogger('kopru')


class Hata(Exception):
    """Bu tur olmadı; iş kuyrukta kalır, sonra yeniden denenir."""


def _adres_uygun(adres):
    """https; düz http yalnız bu bilgisayarda ya da yerel ağda (deneme)."""
    u = urllib.parse.urlsplit(adres)
    if u.scheme == 'https' and u.hostname:
        return True
    if u.scheme != 'http' or not u.hostname:
        return False
    try:
        ip = ipaddress.ip_address(u.hostname)
    except ValueError:
        return u.hostname == 'localhost'
    return ip.is_loopback or ip.is_private


class Sustu(Hata):
    """Veri tamamen gitti; basımdan önce yanıt veren yazıcı sonra yanıt vermedi (fiş büyük olasılıkla çıktı)."""


SURUM = 2  # sunucunun en az sürümü (pb_hooks/yazici.js SURUM)
SUNUCU_ESKI = 'Sunucu eski, güncelleyin: sunucu ve köprü birlikte güncellenir (docs/YAZICI.md).'


class Verilmedi(Exception):
    """Sunucu bu işi basmak için vermedi (basılmış, süresi dolmuş, silinmiş ya da başka köprüde)."""


class Ayar:
    def __init__(self, yol):
        ini = configparser.ConfigParser(interpolation=None)
        ini.BOOLEAN_STATES = {**ini.BOOLEAN_STATES, 'evet': True, 'hayir': False, 'hayır': False}
        if not ini.read(yol, encoding='utf-8'):
            raise Hata(f'Ayar dosyası okunamadı: {yol} (örnek: ayar.ornek.ini)')
        try:
            self.sunucu = ini['sunucu']['adres'].rstrip('/')
            self.anahtar = ini['sunucu']['anahtar']
            ip, _, port = ini['yazici']['adres'].partition(':')
            self.yazici = (ip, int(port or 9100))
            genislik = ini['yazici'].getint('genislik', 80)
            self.nokta = ini['yazici'].getint('nokta', fis.NOKTA[genislik]) // 8 * 8
            self.kes = ini['yazici'].getboolean('kesici', True)
            self.aralik = ini.getfloat('kopru', 'aralik', fallback=15)
        except (KeyError, ValueError):
            raise Hata('Ayar dosyasında eksik ya da hatalı alan var (örnek: ayar.ornek.ini)')
        self.gunluk = Path(yol).resolve().with_name('durum.json')
        if not _adres_uygun(self.sunucu):
            raise Hata('Sunucu adresi https:// ile başlamalı (http yalnız yerel denemede).')


class _Yonlendirmesiz(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):  # anahtar başka adrese taşınmasın
        return None


def ssl_baglami():
    return ssl.create_default_context()  # sertifika ve sunucu adı doğrulanır; kapatan ayar yok


class Sunucu:
    def __init__(self, ayar):
        self.ayar = ayar
        self.kimlik = secrets.token_hex(8)  # süreç başına: aynı anahtarla çalışan köprüler birbirinden ayrılır
        self.acici = urllib.request.build_opener(_Yonlendirmesiz, urllib.request.HTTPSHandler(context=ssl_baglami()))
        self.ac = self.acici.open

    def istek(self, yol, govde=None, baslik=None, zaman_asimi=ZAMAN_ASIMI):
        veri = None if govde is None else json.dumps(govde).encode()
        r = urllib.request.Request(f'{self.ayar.sunucu}{yol}', data=veri, headers={'Content-Type': 'application/json', **(baslik or {})})
        return self.ac(r, timeout=zaman_asimi)

    def kopru(self, yol, govde=None):
        try:
            with self.istek(f'/api/servo/kopru/{yol}', govde, {'X-Yazici': self.ayar.anahtar, 'X-Kopru': self.kimlik}) as c:
                return json.load(c)
        except urllib.error.HTTPError as e:
            if e.code == 401:
                raise Hata('Sunucu yazıcı anahtarını kabul etmiyor (anahtar yenilenmiş ya da özellik kapalı olabilir).')
            if e.code == 404 and govde is not None:
                return None  # iş artık yok ("yeniden bas" yerine geçmiş)
            if e.code == 404:
                raise Hata(f'{SUNUCU_ESKI} Sunucu adresi de yanlış olabilir.')
            raise Hata(f'Sunucu hata verdi: {e.code}')
        except (OSError, ValueError) as e:
            raise Hata(f'Sunucuya ulaşılamıyor: {getattr(e, "reason", e)}')


def _kagit_sor(s, sor=True):
    """Kâğıt durumunun yanıtı; süresinde gelmezse False. Kâğıt yoksa ya da bağlantı kapandıysa hata."""
    if sor:
        s.sendall(KAGIT_SORUSU)
    s.settimeout(KAGIT_BEKLEME)
    try:
        yanit = s.recv(1)
    except socket.timeout:
        return False
    if not yanit:
        raise ConnectionError('yazıcı bağlantıyı kapattı')
    if yanit[0] & KAGIT_YOK:
        raise ConnectionError('kâğıt yok')
    return True


def bas(ayar, hazirla):
    """Fişi yazıcıya yollar. `hazirla` ilk bayttan hemen önce çağrılır ve gönderilecek baytları verir:
    yazıcıya ulaşılamıyorsa ya da kâğıt yoksa hiç çağrılmaz."""
    sustu = False
    try:
        with socket.create_connection(ayar.yazici, timeout=ZAMAN_ASIMI) as s:
            yanitladi = _kagit_sor(s)
            veri = hazirla()
            s.settimeout(ZAMAN_ASIMI)
            s.sendall(veri)
            # aynı anda iki soru beklemez: ilkinin geç gelen yanıtı ikincisininki sanılmasın
            if yanitladi or _kagit_sor(s, sor=False):
                sustu = not _kagit_sor(s)
    except OSError as e:
        raise Hata(f'Yazıcıya basılamadı ({ayar.yazici[0]}:{ayar.yazici[1]}): {e}')
    if sustu:
        raise Sustu(f'Yazıcı ({ayar.yazici[0]}:{ayar.yazici[1]}) basımdan sonra yanıt vermedi.')


class Kopru:
    def __init__(self, ayar):
        self.ayar = ayar
        self.sunucu = Sunucu(ayar)
        self.konu = None
        self.mesgul = False
        # yazıcıya gönderilmiş, yalnız sonuç işareti eksik işler: iş kimliği -> ["gonderildi" | "dogrulanamadi"]
        try:
            self.gunluk = json.loads(ayar.gunluk.read_text(encoding='utf-8'))
        except (OSError, ValueError):
            self.gunluk = {}

    def yaz(self, kimlik, durum):
        if durum:
            self.gunluk[kimlik] = [durum]
        else:
            self.gunluk.pop(kimlik, None)
        gecici = self.ayar.gunluk.with_suffix('.tmp')
        gecici.write_text(json.dumps(self.gunluk), encoding='utf-8')
        os.replace(gecici, self.ayar.gunluk)

    def sahiplen(self, is_):
        """Baytları yollamadan hemen önce işi sunucuda sahiplenir; yanıta göre başlığa "TEKRAR OLABİLİR" girer."""
        yanit = self.sunucu.kopru(f"is/{is_['id']}", {'durum': 'basiliyor'})
        if not yanit or not yanit['bas']:
            raise Verilmedi
        is_['tekrar_olabilir'] = yanit['tekrar_olabilir']
        return fis.escpos(fis.ciz(is_, self.ayar.nokta), self.ayar.kes)

    def tur(self):
        """Bekleyen işleri eskiden yeniye basar; ilk sorunda durur (iptal fişi siparişin önüne geçmesin)."""
        yanit = self.sunucu.kopru('isler')
        if yanit.get('surum', 0) < SURUM:
            raise Hata(SUNUCU_ESKI)
        self.konu = yanit['konu']
        mesgul = yanit.get('mesgul', False)
        if mesgul and not self.mesgul:
            log.info('Fişleri aynı anahtarı kullanan başka bir köprü aldı; süresi dolunca yeniden denenir.')
        self.mesgul = mesgul
        if mesgul:
            return  # günlüğe dokunulmaz: basılıp işareti bekleyen işler olabilir
        isler = yanit['isler']
        if len(isler) < 50:  # listede olmayan iş artık beklemiyor
            for kimlik in set(self.gunluk) - {i['id'] for i in isler}:
                self.yaz(kimlik, None)
        for i in isler:
            durum = self.gunluk.get(i['id'], [None])[0]
            if durum not in ('gonderildi', 'dogrulanamadi'):
                durum = 'gonderildi'
                try:
                    bas(self.ayar, lambda: self.sahiplen(i))
                except Verilmedi:
                    continue
                except Hata as e:
                    # ikinci kez susuyorsa "TEKRAR OLABİLİR" kopyası da gitti: yeniden basmak sırayı tıkar
                    if not (isinstance(e, Sustu) and i['tekrar_olabilir']):
                        try:
                            self.sunucu.kopru(f"is/{i['id']}", {'durum': 'hata'})
                        except Hata:
                            pass
                        raise
                    durum = 'dogrulanamadi'
                    log.warning('%s Fiş iki kez gönderildi; basıldığı doğrulanamadı, panelden yeniden basılabilir.', e)
                self.yaz(i['id'], durum)
                if durum == 'gonderildi':
                    log.info('Basıldı: %s, masa %s', i['tur'], i['icerik']['masa'])
            self.sunucu.kopru(f"is/{i['id']}", {'durum': 'basildi' if durum == 'gonderildi' else durum})
            self.yaz(i['id'], None)

    def dinle(self, uyan):
        """Sunucunun "yeni iş" haberi (PocketBase realtime). Kaçarsa aralıklı sorgu yakalar."""
        while True:
            try:
                if not self.konu:
                    time.sleep(1)
                    continue
                konu = self.konu
                with self.sunucu.istek('/api/realtime', zaman_asimi=360) as akis:
                    olay = ''
                    for satir in akis:
                        satir = satir.decode('utf-8', 'replace').strip()
                        if satir.startswith('event:'):
                            olay = satir[6:]
                        elif satir.startswith('data:') and olay == 'PB_CONNECT':
                            kimlik = json.loads(satir[5:])['clientId']
                            self.sunucu.istek('/api/realtime', {'clientId': kimlik, 'subscriptions': [konu]}).close()
                            uyan.set()  # abonelikten önce gelen iş
                        elif satir.startswith('data:') and olay == konu:
                            uyan.set()
            except Exception:  # bağlantı koptu: yeniden kurulur
                pass
            time.sleep(5)

    def calis(self):
        uyan = threading.Event()
        threading.Thread(target=self.dinle, args=(uyan,), daemon=True).start()
        bekleme, son_hata = 0, ''
        while True:
            uyan.clear()
            try:
                self.tur()
                if son_hata:
                    log.info('Bağlantı düzeldi.')
                bekleme, son_hata = 0, ''
            except Hata as e:
                bekleme = min(bekleme * 2 or 2, EN_COK_BEKLEME)
                if str(e) != son_hata:
                    log.warning('%s Yeniden denenecek.', e)
                son_hata = str(e)
            except Exception:
                bekleme = EN_COK_BEKLEME
                log.exception('Beklenmeyen hata')
            if bekleme:
                time.sleep(bekleme)  # sorun sürerken haberler aralığı kısaltmaz
            else:
                uyan.wait(self.ayar.aralik)


def deneme_isi():
    return {'tur': 'siparis', 'tekrar': False, 'icerik': {
        'masa': '1', 'takma_ad': fis.KELIME['deneme'], 'zaman': datetime.now(timezone.utc).isoformat(),
        'kalemler': [{'ad': 'Şğİıöüç ŞĞİÖÜÇ', 'adet': 1, 'secenekler': [], 'not': ''}],
    }}


def main():
    p = argparse.ArgumentParser(description='Servo yazıcı köprüsü')
    p.add_argument('--ayar', default=str(Path(__file__).with_name('ayar.ini')))
    p.add_argument('--bir-kez', action='store_true', help='kuyruğu bir kez bas ve çık')
    p.add_argument('--deneme', action='store_true', help='sunucuya bağlanmadan deneme fişi bas')
    a = p.parse_args()
    for akis in (sys.stdout, sys.stderr):
        if akis:
            akis.reconfigure(encoding='utf-8', errors='replace')
    # pythonw (Görev Zamanlayıcı) çıktı akışı vermez: günlük ayar dosyasının yanına yazılır
    hedef = logging.StreamHandler(sys.stdout) if sys.stdout else logging.handlers.RotatingFileHandler(
        Path(a.ayar).resolve().with_name('kopru.log'), maxBytes=500_000, backupCount=1, encoding='utf-8')
    logging.basicConfig(level=logging.INFO, format='%(asctime)s %(message)s', handlers=[hedef])
    try:
        ayar = Ayar(a.ayar)
    except Hata as e:
        log.error('%s', e)
        sys.exit(1)
    try:
        fis.denetle()
        if a.deneme:
            veri = fis.escpos(fis.ciz(deneme_isi(), ayar.nokta), ayar.kes)
            bas(ayar, lambda: veri)
            log.info('Deneme fişi yazıcıya gönderildi.')
        elif a.bir_kez:
            Kopru(ayar).tur()
        else:
            log.info('Köprü çalışıyor. Durdurmak için Ctrl+C.')
            Kopru(ayar).calis()
    except (Hata, fis.YaziHatasi) as e:
        log.error('%s', e)
        sys.exit(1)
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
