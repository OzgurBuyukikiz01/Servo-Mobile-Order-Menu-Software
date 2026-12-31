# Köprünün ayarı: sertifika doğrulaması, http sınırı, kesici.
import ssl
import tempfile
import unittest
from pathlib import Path

import kopru


def ayar(adres='https://servo.ornek.com', yazici_ek=''):
    d = tempfile.TemporaryDirectory()
    yol = Path(d.name) / 'ayar.ini'
    yol.write_text(f'[sunucu]\nadres = {adres}\nanahtar = x\n[yazici]\nadres = 127.0.0.1\n{yazici_ek}\n', encoding='utf-8')
    with d:
        return kopru.Ayar(yol)


class Baglanti(unittest.TestCase):
    def test_sertifika_dogrulanir(self):
        b = kopru.ssl_baglami()
        self.assertEqual((b.verify_mode, b.check_hostname), (ssl.CERT_REQUIRED, True))
        isleyiciler = kopru.Sunucu(ayar()).acici.handlers
        https = [h for h in isleyiciler if isinstance(h, kopru.urllib.request.HTTPSHandler)]
        self.assertEqual([h._context.verify_mode for h in https], [ssl.CERT_REQUIRED])

    def test_http_yalniz_yerelde(self):
        for adres in ('http://127.0.0.1:8090', 'http://localhost:8090', 'http://192.168.1.20:8090', 'https://servo.ornek.com'):
            self.assertEqual(ayar(adres).sunucu, adres)
        for adres in ('http://servo.ornek.com', 'http://8.8.8.8', 'http://127.0.0.1.ornek.com', 'http://localhost.ornek.com',
                      'http://192.168.1.20@ornek.com', 'ftp://127.0.0.1', 'servo.ornek.com'):
            with self.assertRaises(kopru.Hata, msg=adres):
                ayar(adres)


class Kesici(unittest.TestCase):
    def test_ayardan_kapatilir(self):
        self.assertTrue(ayar().kes)
        for deger, beklenen in (('evet', True), ('hayir', False), ('hayır', False), ('0', False), ('yes', True)):
            self.assertIs(ayar(yazici_ek=f'kesici = {deger}').kes, beklenen, deger)
        with self.assertRaises(kopru.Hata):
            ayar(yazici_ek='kesici = belki')
