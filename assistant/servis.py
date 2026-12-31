"""Asistan servisi (SPEC 8): PocketBase'den gelen soru ve menüyü modele iletir. Veritabanına erişmez.

Yalnız 127.0.0.1'de dinler ve paylaşılan gizli anahtar ister. Cevabın kurallara uygunluğunu PocketBase denetler.
Çalıştırma: assistant/.venv içindeki python ile `python assistant/servis.py` (ayarlar assistant/.env).
"""
import hmac
import json
import os
import sys
import urllib.parse
import urllib.request
from pathlib import Path

import uvicorn
from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel

KLASOR = Path(__file__).parent
TALIMAT = (KLASOR / 'talimat.txt').read_text(encoding='utf-8')
EN_COK_JETON = 400


def ayar(ad, varsayilan=''):
    return os.environ.get(ad) or varsayilan


def veri(x):
    # "<" kaçırılır: menü metni ya da soru kendi etiketini kapatamaz
    return json.dumps(x, ensure_ascii=False).replace('<', '\\u003c')


# cevap dili sunucudan gelir; sorunun hemen altına, o dilin kendisiyle yazılır
DIL_SATIRI = {
    'tr': 'Cevap dili: Türkçe. "metin" alanını yalnız Türkçe yaz.',
    'en': 'Answer language: English. Write "metin" only in English.',
}


def mesajlar(soru, dil, menu):
    satir = DIL_SATIRI.get(dil) or f'Answer language: {veri(dil)}. Write "metin" only in this language.'
    return [
        {'role': 'system', 'content': TALIMAT},
        {'role': 'user', 'content': f'<menu>{veri(menu)}</menu>\n<soru>{veri(soru)}</soru>\n{satir}'},
    ]


def ek_govde():
    """Sağlayıcıya özel istek alanları (ör. düşünmeyi kapatmak); boşsa hiçbir şey eklenmez."""
    ham = ayar('ASISTAN_EK_GOVDE')
    ek = json.loads(ham) if ham else {}
    if not isinstance(ek, dict):
        raise ValueError('nesne değil')
    return ek


def cikar(icerik):
    """Modelin yazdığından JSON nesnesini alır (kod çiti ya da ön söz olabilir)."""
    nesne = json.loads(icerik[icerik.index('{'):icerik.rindex('}') + 1])
    metin = str(nesne.get('metin', ''))
    if any(satir in metin for satir in TALIMAT.splitlines() if len(satir) >= 30):
        raise ValueError('talimat sızdı')
    return nesne


class _Yonlendirmesiz(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):  # model anahtarı başka adrese taşınmasın
        return None


ACICI = urllib.request.build_opener(_Yonlendirmesiz)


def modele_sor(ileti):
    basliklar = {'Content-Type': 'application/json'}
    if ayar('ASISTAN_ANAHTAR'):
        basliklar['Authorization'] = f"Bearer {ayar('ASISTAN_ANAHTAR')}"
    govde = {'model': ayar('ASISTAN_MODEL'), 'messages': ileti, 'temperature': 0.2, 'max_tokens': EN_COK_JETON, **ek_govde()}
    istek = urllib.request.Request(f"{ayar('ASISTAN_ADRES').rstrip('/')}/chat/completions", json.dumps(govde).encode(), basliklar)
    with ACICI.open(istek, timeout=float(ayar('ASISTAN_ZAMAN_ASIMI', '20'))) as c:
        return json.load(c)['choices'][0]['message']['content']


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


class Istek(BaseModel):
    soru: str
    dil: str
    menu: list


@app.post('/sor')
def sor(istek: Istek, x_gizli: str = Header('')):  # def: engelleyen urllib çağrısı iş parçacığında koşar
    if not hmac.compare_digest(x_gizli.encode(), ayar('ASISTAN_GIZLI').encode()):
        raise HTTPException(401)
    try:
        return {'ham': cikar(modele_sor(mesajlar(istek.soru, istek.dil, istek.menu)))}
    except Exception as e:  # model yok, yavaş ya da bozuk yanıt
        print(f'Model yanıtı alınamadı: {type(e).__name__}', file=sys.stderr)
        raise HTTPException(502)


def env_oku(yol):
    if yol.exists():
        for satir in yol.read_text(encoding='utf-8-sig').splitlines():
            ad, esit, deger = satir.strip().partition('=')
            if esit and not ad.startswith('#'):
                os.environ.setdefault(ad.strip(), deger.strip().strip('"\''))


if __name__ == '__main__':
    env_oku(KLASOR / '.env')
    if len(ayar('ASISTAN_GIZLI')) < 16:
        sys.exit('ASISTAN_GIZLI boş ya da kısa: assistant/.env.example dosyasına bakın.')
    try:
        ek_govde()
    except ValueError:
        sys.exit('ASISTAN_EK_GOVDE geçerli bir JSON nesnesi değil (ör. {"reasoning_effort":"none"}).')
    eksik = [ad for ad in ('ASISTAN_ADRES', 'ASISTAN_MODEL') if not ayar(ad)]
    if eksik:
        sys.exit(f"assistant/.env içinde eksik ayar: {', '.join(eksik)} (açıklamalar: assistant/.env.example).")
    kapi = urllib.parse.urlsplit(ayar('ASISTAN_SERVIS', 'http://127.0.0.1:8095')).port
    uvicorn.run(app, host='127.0.0.1', port=kapi, log_level='warning')
