# SlowPrint – Cloudflare Workers

## Publikacja i podgląd
Gotowy katalog `dist` zawiera HTML, plik `_headers` i katalog `assets`. Cloudflare publikuje cały katalog zgodnie z `wrangler.toml`. Starszy index.html w katalogu głównym nie bierze udziału w publikacji.

Po zmianie źródeł wykonaj `py build.py` i zatwierdź również zmiany w dist. Do podglądu lokalnego użyj `py -m http.server 8000 --directory dist` i otwórz http://localhost:8000/. Moduły JS wymagają serwera HTTP.

Pliki z engine/static są kopiowane z identyfikatorem zawartości. Odwołania {{ASSET:nazwa}} są rozwijane przy budowaniu strony. Reguły pamięci podręcznej edytuj w core/_headers. Silnik Manifold uruchamia się po otwarciu generatora. Zachowaj starsze wersje zasobów przez czas ważności poprzedniego HTML.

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

