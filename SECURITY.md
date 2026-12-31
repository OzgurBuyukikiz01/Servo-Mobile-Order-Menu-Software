# Güvenlik / Security

## Türkçe

Güvenlik açığını **herkese açık issue olarak yazmayın.** Deponun GitHub sayfasında Security → "Report a vulnerability" ile özel olarak bildirin: ne olduğunu, nasıl tekrarlandığını ve sürümü yazın; gerçek müşteri ya da işletme verisi eklemeyin. Bu düğme görünmüyorsa yalnız "özel bir güvenlik bildirimi yapmak istiyorum" diyen, ayrıntısız bir issue açın.

Yalnız son sürüm düzeltilir. Bu gönüllü bir projedir; yanıt süresi taahhüdü yoktur.

Özellikle önemli olanlar: bir işletmenin verisinin başka işletmeye görünmesi, misafirin başka masayı görmesi ya da değiştirmesi, fiyatın istemciden yazılabilmesi, asistanın veri sızdırması.

Kuranlar için:

- İnternete açarken HTTPS kullanın ve PocketBase yönetim panelini (`/_/`) dışarıya kapatın.
- `.env`, `assistant/.env`, `kopru/ayar.ini`, `pb/pb_data` ve yedekler gizlidir.

## English

**Do not report vulnerabilities in a public issue.** Use Security → "Report a vulnerability" on the repository's GitHub page. Describe the problem, how to reproduce it and the version; do not include real customer or business data. If the button is missing, open an issue that only says you want to make a private security report, without details.

Only the latest version is fixed. This is a volunteer project with no guaranteed response time.

Most important to us: one business seeing another's data, a guest seeing or changing another table, prices accepted from the client, and the assistant leaking data.

If you run Servo:

- Use HTTPS on the internet and block outside access to the PocketBase admin panel (`/_/`).
- `.env`, `assistant/.env`, `kopru/ayar.ini`, `pb/pb_data` and backups are secret.
