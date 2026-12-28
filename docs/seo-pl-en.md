# SlowPrint — architektura PL/EN i dane strukturalne

## Ustalenia marki

- Nazwa: SlowPrint.
- Slogan PL: Twój pomysł na wymiar.
- Slogan EN: Your idea, made to fit.
- Sprzedaż fizyczna i dostawa: Polska.
- Generator online: docelowo odbiorcy międzynarodowi, obecnie interfejs polski.
- Bezpłatne pobranie własnego pliku STL; zamówienie wydruku ma osobną wycenę.

## Adresy

Wersja PL pozostaje na dotychczasowych ścieżkach. Poniższe adresy EN są wyłącznie planem technicznym, bez wdrażania pustych stron lub publikacji linków. Nie przekierowujemy według IP ani języka przeglądarki.

| Wersja PL, przygotowana w PR | Planowany odpowiednik EN (nie istnieje) |
| --- | --- |
| / | /en/ |
| /o-slowprint/ | /en/about/ |
| /generator-pudelek-3d/ | /en/box-generator/ |
| /organizer-do-szuflady/ | /en/drawer-organizer/ |
| /organizer-na-srubki/ | /en/screw-organizer/ |

## Implementacja EN

1. Wydzielić tłumaczenia tekstów widocznych w HTML, komunikatów JavaScript, jednostek i etykiet dostępności od logiki geometrii, wyceny i eksportu. Używać jednego źródła logiki generatora i tych samych presetów. Nie kopiować całego silnika na każdą stronę.
2. Udostępnić angielski interfejs generatora pod /en/#generator po zakończeniu tłumaczenia i testów. Wersja EN koncentruje się na STL, podglądzie oraz projektowaniu. Informacja o sprzedaży i dostawie w Polsce jest jawna; odnośnik do fizycznego zamówienia prowadzi do istniejącej ścieżki PL. Nie obiecywać dostawy międzynarodowej.
3. Dla każdej gotowej pary PL/EN zapewnić niezależny HTML z właściwym lang, tytułem i opisem, osobnym canonical wskazującym na siebie oraz widoczne odnośniki językowe. Po potwierdzeniu odpowiedzi HTTP 200 na obu adresach dodać wzajemne hreflang pl i en, także wskazanie własnej wersji. Nie deklarować nieprzetłumaczonych stron, przekierowań ani stron z błędem.
4. Zachować identyfikatory encji #organization, #website i #app niezależnie od języka. Każda strona ma własne #webpage; po uruchomieniu EN zmienić deklarację dostępnych języków odpowiednich encji. Localizować opisy zgodnie z rzeczywistą zawartością.
5. W momencie tworzenia mapy witryny załączyć wyłącznie kanoniczne, indeksowalne adresy z odpowiedzią HTTP 200. Wersję EN dołączyć dopiero po uruchomieniu.

## Schema.org na gałęzi PR

- Organization: nazwa, adres witryny, slogan, opis, istniejący plik logo.png; bez niepotwierdzonych danych rejestrowych i profili sameAs.
- WebSite: nazwa witryny, język pl, wydawca.
- WebApplication: jeden identyfikator generatora, wymagania przeglądarki, język pl, oferta bezpłatnego pobrania STL (0 PLN). Nie dotyczy ceny fizycznych wydruków.
- Service: usługa druku 3D z obszarem Polska, oddzielona od generatora.
- WebPage / AboutPage oraz BreadcrumbList: adres strony, relacje do witryny i marki/generatora, widoczna ścieżka na podstronach.
- Product, cena i dostępność — dopiero dla konkretnych produktów ze zweryfikowanymi danymi i odpowiednią widoczną stroną.
- Nie dodajemy fikcyjnych ocen, opinii, profili ani obietnic dostępności wersji EN. Pytania i odpowiedzi pozostają widoczną treścią, bez oczekiwania na specjalny wynik FAQ.

## Testy przed wdrożeniem

- Uruchomić `node tests/seo-structured-data.cjs` w katalogu repozytorium.
- Połączyć testy statyczne z testem podglądu: sprawdzić HTTP 200 podstron, canonical, nawigację, wybór presetów, podgląd WebGL, eksport i brak regresji w wycenie.
- Sprawdzić JSON-LD w Schema Markup Validator (https://validator.schema.org/) oraz kwalifikowalność Google w Rich Results Test (https://search.google.com/test/rich-results). Brak rzeczywistych ocen może ograniczać wyświetlanie rozszerzonego wyniku aplikacji.
- Przed publikacją potwierdzić docelowy host HTTPS slowprint.pl oraz przekierowania www. Po publikacji osobno sprawdzić indeksację. Schema.org nie zapewnia pozycji ani rekomendacji AI.

Dokumentacja:
- https://schema.org/Organization
- https://schema.org/WebApplication
- https://schema.org/Service
- https://developers.google.com/search/docs/appearance/structured-data/organization
- https://developers.google.com/search/docs/appearance/structured-data/software-app
- https://developers.google.com/search/docs/specialty/international/localized-versions
