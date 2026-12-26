# SlowPrint — aktualizacja na bazie produkcji 6f1919c
26.12.2026

**Nie rozpakowuj całej paczki do repozytorium.** Jest tu sześć plików aktualizacji w katalogu repo, osobny backup oraz instalator. Wersję źródeł odtworzono i porównano bajt w bajt z produkcją (HTML i app.55c0e71372ba.js) przed zmianami. Nie zastępuje starej strony ani nowszego commitu.

## Instalacja (Windows)
1. W GitHub Desktop upewnij się, że masz najnowszy commit i nie ma niezapisanych zmian. Rozpakuj ZIP obok repozytorium.
2. Otwórz PowerShell w rozpakowanej paczce. Użyj prawdziwej ścieżki do swojego repozytorium:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\aktualizuj.ps1 -Repo "C:\sciezka\slowprint"
   ```
   Skrypt najpierw sprawdza sumy wszystkich plików, także starego app. Nie kopiuje nic, jeśli wykryje inną wersję. Nie uruchomiono go na Windows w tym środowisku; sumy i logikę zgodności sprawdzono w Pythonie. Alternatywnie skopiuj wyłącznie zawartość katalogu repo do katalogu repozytorium po ręcznym sprawdzeniu wersji.
3. GitHub Desktop: sprawdź różnice, commit i Push origin. Cloudflare powinien opublikować dist/index.html wskazujący app.460d57bb9524.js. Nie usuwaj starych app.
4. Sprawdź stronę, wyceń STL dla 5 i 6 sztuk, zmień materiał i ilość w koszyku. Nie musisz wysyłać prawdziwego zamówienia.
5. Plik SQL 03 jest dokumentacją migracji już wdrożonej w Supabase. Nie uruchamiaj go drugi raz.

## Wyniki
- Produkcja przed zmianami: HTML 200, app.55c0e71372ba.js 200; zgodność z lokalnie odtworzonym buildem.
- Kalkulator: poprawione rabaty ilościowe oraz przeliczanie materiału; limit 5000 sztuk zgodny z polem kalkulatora; walidacja błędnej geometrii oraz kolejności odczytu pliku.
- Test lokalnego Chromium: prawidłowy STL, zmiana 5 → 6 → 5, zmiana PLA → PETG, brak błędów JS; odrzucenie RPC blokuje zapis i mail, koszyk pozostaje. Network do produkcji zablokowany w teście. Wszystkie rzeczywiste zamówienia i konta nietknięte.
- Supabase ACTIVE_HEALTHY; RLS włączony, gość nie odczytuje zamówień, zalogowany widzi własne. Odebrane EXECUTE funkcji rls_auto_enable zachowane. Indeks user_id/created_at pozostaje. Advisor: ochrona przed wyciekłymi hasłami wyłączona, indeks jeszcze nieużywany; brak nowych ostrzeżeń.
- Serwer: sprawdza znane ceny katalogowe, ilość, sumę i cenę z zadeklarowanej podstawy STL/generatora. Testy SQL: poprawne ceny akceptowane, fałszywe i nieaktualne ilości odrzucane w trybie ścisłym; trigger aktywny, test triggera na tymczasowej tabeli z ROLLBACK. 2 zamówienia i 3 konta zachowane.
- Kompatybilność: produkcyjny trigger nadal toleruje stare pozycje niestandardowe bez podstawy oraz stare ilości do czasu wdrożenia nowego JS. Nowa strona przed wysłaniem RPC wymaga ścisłej formuły. Jeśli RPC jest niedostępne, zachowuje działający ręczny kanał mailowy z wyraźnym oznaczeniem braku kontroli.
- Nie jest to wiarygodna wycena geometrii na serwerze: klient dostarcza objętość/parametry. Finalna wycena nadal wymaga weryfikacji modelu. Po wdrożeniu i wygaśnięciu starego cache należy dopiero rozważyć ścisłe wymuszenie podstawy przez trigger i serwerowy pomiar geometrii/Worker z ochroną antyspamową.
- Monitoring co godzinę aktywny. Ostatnie zapisane uruchomienie miało ograniczenie narzędzia przy HTML; kontrola ręczna potwierdziła HTML i JS, SQL 1.
- Web3Forms bez zmiany klucza lub konfiguracji. Nie wysłano maili. Żadnych zakupów, kasowania kont/zamówień, zmian planu.
- Backup osobno w katalogu backup. Metadane aktualne; pełna zaszyfrowana kopia produkcyjnych danych i test odtworzenia wymagają lokalnych poświadczeń i GPG (instrukcja).

## Cofanie
GitHub Desktop: odwróć commit aktualizacji. Poprzedni app pozostaje w dist. Migracja jest kompatybilna ze starą aplikacją w udokumentowanym zakresie. Jeśli walidacja wykaże nieprzewidzianą niezgodność, skontaktuj się ze mną przed zmianą triggera.
