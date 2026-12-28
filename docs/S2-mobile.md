# Sprint 2 — generator mobilny

Bazą jest `91fa00a` na `sprint-2/mobile-generator`. Numeracja S2.02–S2.04 jest robocza. Zakres wynika z audytu generatora i nie zastępuje pierwotnej specyfikacji.

| Etap | Zmiana | Kontrola w Chromium |
| --- | --- | --- |
| S2.02 | Nagłówki ustawień, pola liczbowe i pasek narzędzi na telefonie. Przycisk kontaktu ustępuje miejsca narzędziom. | Szerokości 320, 360, 390 i 430 px. Jeden rząd przycisków kamery, wysokość co najmniej 44 px, brak kolizji z przyciskiem kontaktu i przewijania całej strony w poziomie. |
| S2.03 | Kadr uwzględnia perspektywę i miejsce na narzędzia. Ponowne dopasowanie po zmianie szerokości widoku oraz wymiarów modelu. | Rzut wierzchołków domyślnego pojemnika, szerokość 240 mm, zestaw rozłożony i złożony. |
| S2.04 | Paleta rozpoznaje pojedyncze dotknięcie. Gest dwoma palcami i przeciągnięcie anulują wybór. | Emulacja dotyku, powrót palca do punktu startu, otwarcie palety w obrębie sceny, wybór koloru i zamknięcie. |

## Powtórzenie testów

1. W katalogu repozytorium wykonaj `python build.py` oraz `node tests/seo-structured-data.cjs`.
2. Uruchom `python -m http.server 8000 --bind 127.0.0.1 --directory dist`.
3. W drugim terminalu z Playwright i Chromium wykonaj kolejno `node tests/generator-mobile.cjs` i `node tests/generator-limits.cjs`. Można ustawić `PORT` i `CHROMIUM_PATH`. Drugi test obejmuje limity, wysokości scen generatora i wyceny, blokadę zbyt dużych części oraz strukturę binarnego STL.

## Bramka przed PR do main — wstrzymane

Poniższe trzy pozycje są **niezbadane**. Przed otwarciem PR zapisz wyniki dla konkretnej rewizji, dołącz dowody i rozwiąż wykryte problemy.

- [ ] **DoD S2.01.** Odzyskaj lub uzgodnij kryteria odbioru. Porównaj je z [raportem S2.01](S2.01.md) i wskaż wynik dla każdego kryterium.
- [ ] **Telefon fizyczny.** Zapisz model, system i przeglądarkę. Sprawdź zmianę orientacji, przewijanie, klawiaturę liczbową, obrót, powiększenie, edycję ścian, paletę, pobieranie STL oraz przejście do wyceny i z powrotem.
- [ ] **Wydruk próbny.** Zapisz parametry projektu, plik STL, drukarkę, materiał i ustawienia slicera. Sprawdź wymiary gotowego pojemnika oraz dopasowanie pokrywki. Dołącz pomiary i zdjęcia.

Po tych kontrolach powtórz testy na docelowej rewizji. Emulacja w Chromium i sprawdzenie pliku STL nie potwierdzają działania na sprzęcie.
