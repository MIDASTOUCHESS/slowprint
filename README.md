# SlowPrint V7.00 — etap 1 modularizacji

## Uruchomienie
Otwórz dist/index.html lub wgraj ten plik na serwer jako index.html. Internet nadal jest potrzebny do usług i bibliotek zewnętrznych.

## Edycja
Edytuj pliki źródłowe, nie dist/index.html. Uruchom `python build.py` (Python 3, bez dodatkowych bibliotek). Na Windows można użyć `py build.py`.

- generators/containers.js — generator pojemników
- views/generator.html — jego interfejs
- commerce/ — koszyk, wycena, sklep, zamówienia i formularze
- config/ — konfiguracja i cennik
- engine/ — biblioteka Manifold/WASM, importy, scena i motyw
- core/ — nawigacja, logo, diagnostyka, CSS i WhatsApp
- modules/ — konto i ulubione
- views/ — widoki zakładek
- index.template.html — szkielet i kolejność składania

Pliki JS są fragmentami jednego modułu ES, nie niezależnymi modułami runtime. Nie zmieniaj kolejności składania bez analizy zależności. Kolejny etap: wydzielenie kontraktów danych, importów i rejestru generatorów.

Weryfikacja: wynik pierwszego builda identyczny bajtowo z V6.76. Nie wykonano testów przeglądarkowych.


## Cloudflare Workers — V1.1
Publikowany katalog: `dist`, zgodnie z `wrangler.toml`. Gotowy `dist/index.html` jest w repozytorium. Po zmianach źródeł uruchom `python build.py` przed publikacją. Zachowaj istniejący katalog `.git`.
