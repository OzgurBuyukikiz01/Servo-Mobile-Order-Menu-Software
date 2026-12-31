# Fiş içeriği: masa, takma ad, adet, seçenek, not, Türkçe harfler; fiyat yok. `python -m unittest` (kopru/ içinde).
import tempfile
import unittest
from pathlib import Path
from unittest import mock

import fis

IS = {
    'id': 'x', 'tur': 'siparis', 'tekrar': False,
    'icerik': {
        'masa': '4', 'takma_ad': 'Şükrü', 'zaman': '2026-12-19T11:05:00.000Z',
        'kalemler': [{'ad': 'Iğdır Çayı', 'adet': 2, 'secenekler': ['Büyük', 'İnce limon'], 'not': 'şekersiz, ılık'}],
    },
}
DEGISIKLIK = {**IS, 'tur': 'degisiklik', 'icerik': {**IS['icerik'], 'kalemler': [
    {'ad': 'Latte', 'eski_adet': 3, 'adet': 1, 'secenekler': [], 'not': '', 'not_silindi': True},
    {'ad': 'Mocha', 'eski_adet': 1, 'adet': 0, 'secenekler': [], 'not': '', 'not_silindi': False},
]}}
HARFLER = 'ŞşĞğİıÖöÜüÇç×·'


def yazilar(is_):
    return [b['metin'] for b in fis.model(is_) if b.get('metin')]


class Icerik(unittest.TestCase):
    def test_siparis(self):
        y = yazilar(IS)
        self.assertEqual(y[0], 'Masa 4')
        self.assertIn('Şükrü', y[1])
        self.assertRegex(y[1], r'\d\d:\d\d$')
        self.assertIn('2 × Iğdır Çayı', y)
        self.assertIn('Büyük, İnce limon', y)
        self.assertIn('Not: şekersiz, ılık', y)
        tumu = ' '.join(y)
        for yasak in ('₺', 'TL', 'TEKRAR', 'İPTAL', 'DEĞİŞİKLİK', 'kurus'):
            self.assertNotIn(yasak, tumu)

    def test_masa_adi_en_buyuk(self):
        boyutlar = [b['boyut'] for b in fis.model(IS) if b.get('metin')]
        self.assertGreater(boyutlar[0], max(boyutlar[1:]))

    def test_degisiklik_iptal_tekrar_seritleri(self):
        for is_, serit in ((DEGISIKLIK, 'DEĞİŞİKLİK'), ({**IS, 'tur': 'iptal'}, 'İPTAL')):
            ilk = fis.model(is_)[0]
            self.assertEqual((ilk['metin'], ilk['ters']), (serit, True))
        ilk = fis.model({**IS, 'tekrar': True})[0]
        self.assertEqual((ilk['metin'], ilk['ters']), ('TEKRAR', True))
        ilk = fis.model({**IS, 'tekrar': True, 'tekrar_olabilir': True})
        self.assertEqual((ilk[0]['metin'], ilk[0]['ters']), ('TEKRAR OLABİLİR', True))
        self.assertNotIn('TEKRAR', [b.get('metin') for b in ilk[1:]])
        y = yazilar(DEGISIKLIK)
        self.assertIn('3 yerine 1 × Latte', y)
        self.assertIn('Not kaldırıldı', y)
        self.assertIn('1 yerine 0 × Mocha', y)
        self.assertIn('Çıkarıldı', y)


class Resim(unittest.TestCase):
    def test_her_turkce_harfin_sekli_var(self):
        for c in HARFLER:
            self.assertTrue(fis.yazi_var(c), f'U+{ord(c):04X}')
        self.assertFalse(fis.yazi_var('\U0001F600'))

    def test_genislikler_ve_tasma(self):
        uzun = {**IS, 'icerik': {**IS['icerik'], 'masa': 'Bahçe arka köşe ' * 3, 'takma_ad': 'W' * 30,
                                 'kalemler': [{'ad': 'Ç' * 80, 'adet': 50, 'secenekler': ['x' * 100], 'not': 'n' * 200}]}}
        for mm, nokta in ((58, 384), (80, 576)):
            for is_ in (IS, DEGISIKLIK, uzun):
                resim = fis.ciz(is_, nokta)
                self.assertEqual((resim.mode, resim.width), ('1', nokta), mm)
                # sağ ve sol kenarda yazı kesilmez (ters şeritler kenara kadar siyahtır)
                if is_['tur'] == 'siparis':
                    for x in (0, nokta - 1):
                        self.assertTrue(all(resim.getpixel((x, y)) for y in range(resim.height)), (mm, x))

    def test_escpos(self):
        veri = fis.escpos(fis.ciz(IS, 384))
        self.assertTrue(veri.startswith(b'\x1b@\x1dv0\x00' + bytes([48, 0])))
        self.assertTrue(veri.endswith(b'\x1dVB\x00'))
        kesmesiz = fis.escpos(fis.ciz(IS, 384), kes=False)
        self.assertNotIn(b'\x1dV', kesmesiz)
        self.assertTrue(kesmesiz.endswith(b'\x1bd\x04'))  # yırtma çubuğunu geçsin

    def test_sonda_bos_satir(self):
        for nokta in (384, 576):
            resim = fis.ciz(IS, nokta)
            alt = resim.crop((0, resim.height - 120, nokta, resim.height))
            self.assertTrue(alt.getextrema()[0], nokta)  # en koyu nokta bile beyaz


class YaziTipi(unittest.TestCase):
    def test_denetim_gecer(self):
        fis.denetle()

    def test_bozuk_ya_da_eksik_harfli_dosyada_durur(self):
        with tempfile.TemporaryDirectory() as d:
            bozuk = Path(d) / 'bozuk.ttf'
            bozuk.write_text('yazı tipi değil')
            # webin latin alt kümesi: ğ, ş, İ yok
            eksik = fis.KLASOR.parent / 'web' / 'src' / 'fonts' / 'onest-latin.woff2'
            for yol in (bozuk, eksik, Path(d) / 'yok.ttf'):
                with mock.patch.object(fis, 'YAZI', yol), self.assertRaisesRegex(fis.YaziHatasi, 'Yazı tipi'):
                    fis._font.cache_clear(), fis.yazi_var.cache_clear()
                    fis.denetle()
        fis._font.cache_clear(), fis.yazi_var.cache_clear()


if __name__ == '__main__':
    unittest.main()
