// "Sorun bildir": GitHub'ın hata formunu yalnız sürüm ve tarayıcı bilgisiyle dolu açar; gönderen kullanıcıdır.
// İşletme, sipariş, müşteri ve site adresi hiçbir zaman eklenmez. Alan adları .github/ISSUE_TEMPLATE/hata.yml ile aynıdır.
import { version } from '../../../package.json'

const DEPO = 'https://github.com/OzgurBuyukikiz01/Servo-Mobile-Order-Menu-Software'
export const SURUM = version

export const sorunAdresi = (tarayici: string) =>
  `${DEPO}/issues/new?${new URLSearchParams({ template: 'hata.yml', surum: SURUM, tarayici: tarayici.slice(0, 300) })}`
