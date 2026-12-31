"""Her fiş türünün PNG önizlemesini docs/denemeler altına yazar: python kopru/onizleme.py"""
from pathlib import Path

import fis
from test_fis import DEGISIKLIK, IS

HEDEF = Path(__file__).resolve().parent.parent / 'docs' / 'denemeler'
SIPARIS = {**IS, 'icerik': {**IS['icerik'], 'kalemler': [
    {'ad': 'Latte', 'adet': 2, 'secenekler': ['Bitkisel süt'], 'not': 'az köpüklü'},
    {'ad': 'Iğdır kayısılı cheesecake', 'adet': 1, 'secenekler': [], 'not': 'çatal iki tane olsun'},
]}}
for tur, is_ in (('siparis', SIPARIS), ('degisiklik', DEGISIKLIK), ('iptal', {**SIPARIS, 'tur': 'iptal'})):
    for mm, nokta in fis.NOKTA.items():
        fis.ciz(is_, nokta).save(HEDEF / f'fis-{tur}-{mm}mm.png')
fis.ciz({**SIPARIS, 'tekrar': True}, 384).save(HEDEF / 'fis-tekrar-58mm.png')
