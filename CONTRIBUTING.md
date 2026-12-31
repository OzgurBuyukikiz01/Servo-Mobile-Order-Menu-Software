# Katkı / Contributing

## Türkçe

1. Önce bir issue açın; büyük değişikliklerde kapsamı baştan konuşalım. Ne yapılacağını `docs/SPEC.md` tanımlar, orada olmayan özellik eklenmez.
2. Kurulum: README.tr.md, "Docker'sız". Geliştirmede `npm run pb` ve ayrı pencerede `npm run dev` (http://localhost:5173).
3. Testler için ayrıca Python 3.10 ya da üstü gerekir:
   - `python -m pip install -r kopru/requirements.txt`
   - `python -m venv assistant/.venv`, sonra o ortamın python'uyla `-m pip install -r assistant/requirements.txt`
4. Değişiklikten önce yetki kuralları, sipariş durumları, hesap bölme ve asistan doğrulaması için başarısız bir test yazın. Sonunda `npm run build` ve `npm test` geçmeli.
5. Kurallar: tutarlar kuruş cinsinden tam sayı; işletme kimliği yalnız oturumdan türetilir; arayüz metni `web/src/locales/` içine iki dilde yazılır; şema yalnız `pb/pb_migrations/` ile, geri adımıyla değişir; yeni bağımlılık önce konuşulur.
6. Gerçek işletme, müşteri bilgisi, parola ya da anahtar commit etmeyin.

Katkınız MIT lisansıyla yayımlanır.

## English

1. Open an issue first and agree on the scope of larger changes. `docs/SPEC.md` (Turkish) defines what the product does; features outside it are not added.
2. Setup: "Without Docker" in the README. While developing, run `npm run pb` and, in another window, `npm run dev` (http://localhost:5173).
3. The tests also need Python 3.10 or newer:
   - `python -m pip install -r kopru/requirements.txt`
   - `python -m venv assistant/.venv`, then `-m pip install -r assistant/requirements.txt` with that environment's python
4. Write a failing test first for access rules, order states, bill splitting and assistant validation. `npm run build` and `npm test` must pass at the end.
5. Rules: amounts are integers in kuruş; the business id comes only from the session; interface text goes into `web/src/locales/` in both languages; the schema changes only through `pb/pb_migrations/`, with a down step; discuss new dependencies first.
6. Never commit real business or customer data, passwords or keys.

Your contribution is published under the MIT License. Code and comments are in Turkish; issues and pull requests may be in either language.
