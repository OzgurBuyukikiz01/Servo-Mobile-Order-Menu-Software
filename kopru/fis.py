"""Fiş tasarımı: iş → blok listesi (model) → 1 bitlik resim (ciz) → ESC/POS (escpos).

Fiş resim olarak basılır; yazıcının karakter tablosu kullanılmaz, Türkçe harfler bozulmaz.
Yazı tipi: fontlar/ altındaki Onest TTF (değişken ağırlık). Açılışta `denetle` ile sınanır.
"""
import json
from datetime import datetime
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

KLASOR = Path(__file__).parent
KELIME = json.loads((KLASOR / 'metinler.json').read_text(encoding='utf-8'))['tr']
YAZI = KLASOR / 'fontlar' / 'Onest[wght].ttf'
TURKCE = 'ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZabcçdefgğhıijklmnoöprsştuüvyz0123456789×·'
ALT = 120  # kesiciden önce boş pay (nokta; 203 dpi'da 15 mm)
NOKTA = {58: 384, 80: 576}
KENAR = 8


class YaziHatasi(Exception):
    pass


@lru_cache(maxsize=None)
def _font(boyut, kalinlik):
    f = ImageFont.truetype(str(YAZI), boyut)
    f.set_variation_by_axes([kalinlik])
    return f


def _iz(f, c):
    im = Image.new('1', (64, 64), 0)
    ImageDraw.Draw(im).text((16, 48), c, font=f, fill=1, anchor='ls')
    return im.tobytes()


@lru_cache(maxsize=None)
def yazi_var(c):
    """Yazı tipi harfin şeklini taşıyor mu."""
    f = _font(32, 400)
    return c == ' ' or _iz(f, c) not in (_iz(f, '\uffff'), _iz(f, ' '))


def denetle():
    """Yazı tipi açılıyor ve Türkçe harfleri taşıyor; yoksa bozuk fiş basmadan durulur."""
    try:
        eksik = [c for c in TURKCE if not yazi_var(c)]
    except Exception as e:  # dosya yok, bozuk ya da Pillow değişken yazı tipini açamıyor
        raise YaziHatasi(f'Yazı tipi açılamadı: {YAZI} ({e}). Köprü klasörünü yeniden kopyalayın.')
    if eksik:
        raise YaziHatasi(f'Yazı tipinde Türkçe harfler eksik ({"".join(eksik)}): {YAZI}')


def model(is_):
    """Fişte yazacaklar, yukarıdan aşağıya. Boyutlar 58 mm içindir; 80 mm'de büyütülür."""
    i = is_['icerik']
    bloklar = []

    def ekle(metin, boyut, kalin=False, ters=False, girinti=0, orta=False, ust=0):
        bloklar.append({'metin': metin, 'boyut': boyut, 'kalin': kalin, 'ters': ters, 'girinti': girinti, 'orta': orta, 'ust': ust})

    tekrar = 'tekrar_olabilir' if is_.get('tekrar_olabilir') else 'tekrar' if is_.get('tekrar') else None
    if tekrar:
        ekle(KELIME[tekrar], 48, True, ters=True, orta=True)
    if is_['tur'] != 'siparis':
        ekle(KELIME[is_['tur']], 48, True, ters=True, orta=True)
    ekle(f"{KELIME['masa']} {i['masa']}", 76, True, orta=True)
    saat = datetime.fromisoformat(i['zaman'].replace('Z', '+00:00')).astimezone().strftime('%H:%M')
    ekle(f"{i['takma_ad']} · {saat}", 30, orta=True)
    bloklar.append({'cizgi': True})
    for k in i['kalemler']:
        adet = str(k['adet'])
        if k.get('eski_adet', k['adet']) != k['adet']:
            adet = f"{k['eski_adet']} {KELIME['yerine']} {adet}"
        ekle(f"{adet} × {k['ad']}", 42, True, ust=14)
        if k.get('eski_adet') is not None and k['adet'] == 0:
            ekle(KELIME['cikarildi'], 30, True, girinti=24)
        if k['secenekler']:
            ekle(', '.join(k['secenekler']), 30, girinti=24)
        if k.get('not'):
            ekle(f"{KELIME['not']}: {k['not']}", 30, True, girinti=24)
        if k.get('not_silindi'):
            ekle(KELIME['not_silindi'], 30, True, girinti=24)
    return bloklar


def _yazi(metin):
    return ''.join(c if yazi_var(c) else '?' for c in metin)


def _en(metin, boyut, kalinlik):
    return _font(boyut, kalinlik).getlength(_yazi(metin))


def _satirlar(metin, boyut, kalinlik, en):
    satir = ''
    for kelime in metin.split():
        aday = f'{satir} {kelime}'.strip()
        if _en(aday, boyut, kalinlik) <= en:
            satir = aday
            continue
        if satir:
            yield satir
        # tek başına sığmayan sözcük harf harf bölünür
        while _en(kelime, boyut, kalinlik) > en:
            n = len(kelime)
            while n > 1 and _en(kelime[:n], boyut, kalinlik) > en:
                n -= 1
            yield kelime[:n]
            kelime = kelime[n:]
        satir = kelime
    if satir:
        yield satir


def ciz(is_, nokta):
    oran = 1 if nokta <= 384 else 1.25
    cizimler, y = [], KENAR  # (işlev, y)
    for b in model(is_):
        if b.get('cizgi'):
            cizimler.append(lambda d, y=y: d.rectangle((KENAR, y + 8, nokta - KENAR - 1, y + 11), fill=0))
            y += 24
            continue
        boyut, kalinlik = round(b['boyut'] * oran), 700 if b['kalin'] else 500
        sol = KENAR + b['girinti']
        y += b['ust']
        for satir in _satirlar(b['metin'], boyut, kalinlik, nokta - sol - KENAR):
            yukseklik = round(boyut * 1.3)

            def yaz(d, y=y, satir=satir, boyut=boyut, kalinlik=kalinlik, sol=sol, b=b, yukseklik=yukseklik):
                if b['ters']:
                    d.rectangle((0, y, nokta - 1, y + yukseklik - 1), fill=0)
                x = (nokta - _en(satir, boyut, kalinlik)) / 2 if b['orta'] else sol
                d.text((x, y + boyut), _yazi(satir), font=_font(boyut, kalinlik), fill=1 if b['ters'] else 0, anchor='ls')

            cizimler.append(yaz)
            y += yukseklik
        y += 4
    resim = Image.new('1', (nokta, y + ALT), 1)
    d = ImageDraw.Draw(resim)
    for c in cizimler:
        c(d)
    return resim


def escpos(resim, kes=True):
    """Sıfırla, resmi şeritler hâlinde bas (GS v 0; 1 = siyah); kes ya da (kesicisiz) yırtma payı kadar besle."""
    en = resim.width // 8
    veri = bytes(b ^ 0xFF for b in resim.tobytes())
    cikti = [b'\x1b@']
    for bas in range(0, resim.height, 128):
        satir = min(128, resim.height - bas)
        cikti.append(b'\x1dv0\x00' + en.to_bytes(2, 'little') + satir.to_bytes(2, 'little'))
        cikti.append(veri[bas * en:(bas + satir) * en])
    cikti.append(b'\x1dVB\x00' if kes else b'\x1bd\x04')  # GS V B kesme yerine kendisi besler
    return b''.join(cikti)
