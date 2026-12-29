# Sprint 2 — zbiorcza paczka do PR

Baza `c6f4b21`. Zakres odbioru wynika ze zlecenia zbiorczego S2.00–S2.12. Pierwotna lista kryteriów etapów nie jest dostępna w repozytorium.

## Powtarzalna weryfikacja

Z katalogu głównego uruchom `python tests/run.py`. Potrzebne są Python 3, Node.js, Playwright i Chromium z WebGL. Jeśli Chromium jest zainstalowany systemowo, ustaw `CHROMIUM_PATH` na ścieżkę do programu. Skrypt buduje stronę, uruchamia serwer na wolnym porcie interfejsu lokalnego i wykonuje kolejno wszystkie testy CJS. Testy koszyka kończą się usunięciem produktu, bez składania zamówienia.

| Test | Kryterium |
| --- | --- |
| generator-limits | Odczyt binarnych STL 120 × 90 × 35 i 240 × 240 × 260 mm, skończone współrzędne, jednostkowe normalne, sparowane i przeciwnie skierowane krawędzie. Przekroczenie każdej osi, brak geometrii i NaN powodują błąd. Ponadlimitowy model nie trafia do koszyka ani do pobrania. |
| generator-cart | Desktop 1440 × 900 i emulacja telefonu 390 × 844. Kod projektu, materiał, cena, ilość, odświeżenie i usunięcie. Na desktopie także układ kolumn i przejście do wyceny i z powrotem. |
| generator-mobile | Kadrowanie, wymiary, gesty, kontrolki kamery i ręczne przesuwanie przegród. |
| generator-scroll | Widoczność sceny przy przewijaniu trzech sekcji na czterech rozmiarach ekranu. |
| seo-structured-data | R05 sprawdza kanoniczne adresy, graf JSON-LD, spójność encji i odnośniki dla pięciu źródeł i pięciu stron w dist. Sprawdza też lokalne zasoby src i logo. |

Wymiary BLV dotyczą pojedynczych części w orientacji druku. Rozłożony zestaw może wymagać osobnego drukowania. Tolerancja numeryczna kontroli geometrii wynosi 0,001 mm. Testy dotyczą wskazanych scenariuszy w Chromium.

## Do potwierdzenia poza automatyzacją

- Oficjalne kryteria etapów, w tym DoD S2.01.
- Pełna obsługa na fizycznym telefonie z klawiaturą ekranową i zmianą orientacji.
- Próbny wydruk i dopasowanie pokrywki.

## Kolejność wdrożenia aktualizacji katalogu i cen

1. Zastosuj [`repo/database/04-price-version.sql`](../repo/database/04-price-version.sql) w bazie obsługującej formularz wyceny.
2. Zweryfikuj RPC `validate_order_quote` dla wersji 1 i 2. Wersja 1 zachowuje zgodność ze starszym frontendem, a wersja 2 liczy PLA Matte po 70 zł/kg i PETG po 60 zł/kg.
3. Opublikuj frontend i sprawdź generator, katalog i koszyk. Produkcyjny formularz wyceny sprawdź na uzgodnionym zgłoszeniu testowym.

- `[NIESPRAWDZONE] MIGRACJA-PROD` — `repo/database/04-price-version.sql`. Potwierdzić wdrożenie migracji, działanie RPC i dostarczenie zgłoszenia w produkcji.
- `[NIESPRAWDZONE] VAT` — `CONFIG.vat`. Aktualny wzór jest częścią dotychczasowej wyceny orientacyjnej. Potwierdzić status podatkowy przed automatyzacją zakupu.
- `[NIESPRAWDZONE] SPRZĘT` — rzeczywiste pole Prusa MINI oraz rezerwa sprzętowa 1 zł/h. Limity w generatorze wynikają z `CONFIG.bed` dla BLV.
