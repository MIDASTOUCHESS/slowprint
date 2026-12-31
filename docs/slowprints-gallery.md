# Kolekcja slowprints

## Gdzie szukać zmian

- `[GALERIA-01]` Strona główna i sklep · `views/start.html`, `views/sklep.html`, `commerce/shop.js`. Kolekcja warsztatowa jest wyłączona. Identyfikator p4 nadal występuje w historycznych danych.
- `[GALERIA-02]` Zdjęcia aranżacyjne · `engine/static/scene-*.webp` i `collection.webp` to wizualizacje na podstawie referencji. `form-*.webp` to widoki brył z paczki STL HQ. Akcesoria są poglądowe. Do weryfikacji kształtu służy widok „Model STL”.
- `[GALERIA-03]` Wymiary w mm, objętość w cm³, powierzchnia w mm² i kolory · `config/catalog.js`. Identyfikator modelu odpowiada prefiksowi w paczce HQ, np. 16 to plik 16-rodzinny.stl i nazwa sklepowa Pracownia. Każdy kolor ma osobną pozycję w koszyku. Generatory i wycena zachowują dawną czerń i biel. PETG ma tylko te dwa kolory.
- `[GALERIA-04]` Motyw · `core/styles/gallery.css`, `core/styles/editorial.css`, `core/styles/fonts.css`. Jasny motyw aplikacji nadal można wybrać. Cztery niezależne podstrony informacyjne używają motywu ciemnego.
- `[GALERIA-05]` Kontrola ceny · `repo/database/05-gallery.sql`, aktualizacja po 04. Nowe identyfikatory sp-* wymagają zgodnego walidatora. Porównuje identyfikator, nazwę, materiał, kolor, cenę jednostkową, ilość i łączną kwotę. Po zmianie kalkulatora lub modeli sprawdzić ceny po obu stronach. `python tests/run.py` przebudowuje dist i uruchamia testy przeglądarkowe, w tym `tests/gallery.cjs`. SQL zawiera odrębne testy transakcyjne.
- `[NIESPRAWDZONE]` Produkcyjny stan funkcji w Supabase, faktyczna obsługa zgłoszenia i e-maila, odcienie oraz wymiary fizycznych wydruków, VAT i koszty po cięciu w slicerze. Ceny są orientacyjne.
- Cofnięcie zmian w kodzie przez `git revert` commita galerii i ponowny `python build.py`. Jeśli zastosowano 05, po wycofaniu nowego frontendu poprzedni walidator przywraca skrypt 04. Skrypty nie zmieniają istniejących zamówień.
