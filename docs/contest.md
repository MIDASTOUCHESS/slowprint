# Projekt miesiąca

## Co trafia do pracowni

W aktywnej edycji pod ustawieniami generatora pojawia się „Zgłoś projekt”. Uczestnik podaje nazwę projektu, adres e-mail i akceptuje regulamin. Po wyborze „Wyślij zgłoszenie” aplikacja sprawdza aktualny model i siatkę kompletu. Wysyła kod SP1, nazwę projektu, adres, oznaczenie edycji i potwierdzenie akceptacji. Kod opisuje parametry tego generatora, w tym materiał i kolory. Plik STL powstaje lokalnie na żądanie. Darmowe pobranie nie wymaga udziału ani konta.

Interfejs pokazuje sukces tylko po potwierdzeniu zapisu przez Worker. Limit to jedno zgłoszenie na adres e-mail w danym miesiącu. Adres e-mail nie jest weryfikowany. Sam wpis w bazie nie potwierdza, że model nadaje się do produkcji.

## Uruchomienie edycji

1. Ustal i opublikuj regulamin oraz informację o przetwarzaniu danych, w tym czas retencji. Opisz nagrodę, kryteria oceny, skład jury, termin decyzji i sposób kontaktu. Przygotuj osobny, trwały adres dokumentu dla każdej edycji. Sprawdź, czy otwiera właściwy dokument w przeglądarce bez logowania.
2. Przygotuj prywatną bazę Cloudflare D1. Po zatwierdzeniu schematu zastosuj w wybranej bazie `database/03-contest.sql`. Skonfiguruj w Workerze binding D1 `CONTEST_DB` i ogranicznik żądań Cloudflare `CONTEST_LIMIT`. Plik `wrangler.toml` kieruje `/api/contest` do Workera, a pozostałe zasoby do `ASSETS`.
3. Ustaw `CONTEST_RULES` na ścieżkę regulaminu w obrębie tej samej domeny, zaczynającą się od pojedynczego ukośnika. Skonfiguruj `CONTEST_EDITION` w formacie `YYYY-MM` dla zatwierdzonego miesiąca. Miesiąc wyznacza zegar serwera w strefie Europe/Warsaw. Po jego zakończeniu zgłoszenia przestają być przyjmowane. Kolejna edycja wymaga ustawienia nowego miesiąca i adresu regulaminu.
4. Najpierw przetestuj na odrębnej instancji z testową bazą. GET `/api/contest` powinien zwrócić aktywną edycję i właściwy adres regulaminu. Sprawdź zgłoszenie testowe, duplikat (409), zły kod (400), limit (429) oraz odtworzenie i eksport. Wyłączenie edycji przez usunięcie `CONTEST_EDITION` powinno ukryć zaproszenie po odświeżeniu i zablokować zapis (403).

## Odtworzenie przez pracownię

1. Osoba z dostępem do prywatnej bazy pobiera kody wybranej edycji. Na etapie oceny można pominąć adresy uczestników.

   ```sql
   SELECT rowid, title, code, created_at
   FROM contest_entries
   WHERE edition = ?
   ORDER BY created_at, rowid;
   ```

   Parametr oznacza wybrany miesiąc. Zachowaj identyfikator wpisu do późniejszego kontaktu. Treść tytułu i kod pochodzą od użytkownika. Nie uruchamiaj ich jako poleceń.
2. Otwórz `/#generator`, poczekaj na model i rozwiń „Masz kod projektu? Odtwórz go tutaj”. Wklej cały kod zaczynający się od `SP1.` i wybierz „Wczytaj projekt”. Funkcja działa również po zakończeniu edycji. Przed wczytaniem możesz skopiować aktualny kod, żeby wrócić do własnych ustawień.
3. Jeżeli generator zgłosi różnicę w ustawieniach, porównaj je z oryginałem przed dalszymi pracami. Przy prawidłowym odtworzeniu pobierz STL, sprawdź każdy element w slicerze, wymiary, materiał i koszt produkcji. Zachowaj wersję generatora używaną w danej edycji.
4. Jury wybiera projekt według regulaminu. Kontakt z laureatem, wysyłka nagrody i usuwanie danych zgodnie z polityką retencji są po stronie organizatora. Aplikacja nie losuje nagród ani nie wysyła automatycznych wiadomości.
