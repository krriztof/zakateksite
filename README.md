# Restauracja Zakątek – strona internetowa

Statyczna strona w czystym HTML, CSS i JavaScript, publikowana przez GitHub Pages:
**https://krriztof.github.io/zakateksite/**

Strony `*.html` w katalogu głównym są **generowane** przez `build.js` z plików w folderze `_src/`.
Nie edytuj ich ręcznie – zmiana zniknie przy następnym buildzie.

## Szybki start

```bash
# jednorazowo na nowym komputerze (instaluje "sharp" do tworzenia miniatur zdjęć)
npm install

# po każdej zmianie w _src/ albo w zdjęciach
npm run build          # albo: node build.js

# podgląd lokalny (opcjonalnie) – http://localhost:8000
python -m http.server 8000
```

Potem `git commit` i `git push` – GitHub Pages zaktualizuje stronę w 1–2 minuty.

Wymagany jest Node.js. Paczka `sharp` (z `npm install`) służy tylko do tworzenia miniatur –
bez niej build też zadziała, ale nowe zdjęcia trafią na stronę w pełnym rozmiarze
(build wypisze wtedy ostrzeżenie). Na stronę ani na GitHub Pages nie trafia żadna paczka.

Jeśli w danych jest błąd (zła data, brakujące zdjęcie, zepsuty link), build zatrzyma się
z opisem problemu i nie nadpisze żadnej strony.

Build sam tworzy też dwa rodzaje plików pomocniczych (commituj je razem ze stronami):

- `assets/img/miniatury/` – lekkie kopie zdjęć (WebP, szer. 800 px) do kafelków i kart;
  pełne zdjęcie przeglądarka pobiera tylko w powiększeniu i na ekranach, które go potrzebują.
  Miniatura powstaje ponownie tylko, gdy zmienisz zdjęcie,
- `assets/css/vendor.css` – tylko te reguły Bootstrapa i ikon, których strona używa
  (ok. 14 KB zamiast 323 KB).

## Co gdzie edytować

| Chcę zmienić…                                          | Plik                                            |
|--------------------------------------------------------|-------------------------------------------------|
| telefon, e-mail, adres, godziny, PDF-y, pozycje menu   | `_src/site.json`                                |
| zdjęcia w galerii (i zajawkę na stronie głównej)       | `_src/data/galeria.json` + plik w `assets/img/galeria/` |
| wydarzenia w aktualnościach (i na stronie głównej)     | `_src/data/wydarzenia.json`                     |
| pytania FAQ                                            | `_src/pages/faq.html`                           |
| treść podstrony, jej tytuł i opis dla Google           | `_src/pages/<strona>.html`                      |
| nagłówek z menu / stopkę / pasek „Planujesz przyjęcie?” | `_src/partials/header.html` / `footer.html` / `cta.html` |
| kolory, czcionki, cienie                               | zmienne na początku `assets/css/main.css`       |

## Jak dodać zdjęcie do galerii

1. Wgraj zdjęcie do właściwego folderu, np. `assets/img/galeria/dania/pierogi-ruskie.jpg`
   (małe litery, bez spacji i polskich znaków; najlepiej JPG o dłuższym boku ok. 1600 px).
2. W `_src/data/galeria.json` dopisz linię albo uzupełnij istniejący wpis „Zdjęcie wkrótce”:
   ```json
   { "kategoria": "dania", "plik": "galeria/dania/pierogi-ruskie.jpg", "opis": "Talerz pierogów ruskich ze skwarkami", "podpis": "Pierogi ruskie ze skwarkami" },
   ```
   - `opis` – co widać na zdjęciu (dla osób niewidomych i Google),
   - `podpis` – krótki tytuł widoczny w powiększeniu,
   - `"naGlownej": 1` … `4` – zdjęcie trafi do zajawki galerii na stronie głównej.
3. `npm run build`. Wymiary zdjęcia build odczyta sam i utworzy miniaturę.

## Jak dodać wydarzenie

W `_src/data/wydarzenia.json` skopiuj istniejący blok `{ ... }` i zmień pola. Minimum:

```json
{
  "tytul": "Wieczór włoski",
  "etykieta": "Kolacja",
  "od": "2027-04-17",
  "godziny": "od 18:00",
  "opis": "Kolacja z kuchnią włoską i muzyką na żywo.",
  "przycisk": "Zarezerwuj",
  "temat": "Wieczór włoski - rezerwacja"
}
```

- Datę podajesz raz – plakietka „17 KWI” i tekst „sobota, 17 kwietnia 2027” powstają same.
  Wydarzenie kilkudniowe: dodaj `"do": "RRRR-MM-DD"`. Cały miesiąc: `"od": "2027-05"`.
- Kolejność wpisów nie ma znaczenia – strona sortuje je według daty.
- Po dacie zakończenia karta sama oznacza się jako „Zakończone”; stare wpisy można usunąć.
- Grafika: wgraj plik do `assets/img/wydarzenia/` i dodaj `"obraz": "wydarzenia/plik.jpg"`
  oraz `"obrazOpis"`. Bez obrazu pojawi się grafika zastępcza.
- Pełny opis pól jest na początku pliku (`_instrukcja`).

## Jak dodać pytanie FAQ

W `_src/pages/faq.html`, w wybranej grupie:

```html
<faq-item id="psy" pytanie="Czy można przyjść z psem?">
  <p>Tak, w ogródku letnim psy są mile widziane.</p>
</faq-item>
```

`id` musi być unikalne (bez spacji i polskich znaków) – działa też jako link `faq.html#psy`,
który od razu rozwija pytanie.

## Struktura projektu

```
_src/                      źródła stron (folder nie jest publikowany – zaczyna się od "_")
  site.json                dane wspólne
  data/galeria.json        zdjęcia galerii
  data/wydarzenia.json     wydarzenia
  layout.html              szkielet każdej strony
  partials/                nagłówek, stopka, nagłówek podstrony, pasek CTA
  pages/                   treść podstron
assets/
  css/main.css             jeden arkusz stylów (spis treści na początku pliku)
  css/vendor.css           używane reguły Bootstrap + ikon (generowany)
  js/main.js               jeden skrypt: menu, galeria, lightbox, FAQ, wydarzenia
  img/galeria/<kategoria>/ zdjęcia galerii (pełny rozmiar)
  img/wydarzenia/          grafiki wydarzeń
  img/miniatury/           miniatury WebP (generowane)
  img/placeholder.svg      grafika „Zdjęcie wkrótce”
  pdf/                     menu w PDF
  vendor/                  pełne źródła Bootstrap CSS i Bootstrap Icons (z nich powstaje vendor.css)
build.js                   generator stron (Node.js; sharp tylko do miniatur)
*.html                     strony wygenerowane – nie edytować ręcznie
```

## Składnia szablonów (`_src/`)

| Zapis                         | Działanie                                                     |
|-------------------------------|---------------------------------------------------------------|
| `{{telefon}}`, `{{email}}`…   | wartość z `site.json` (lub z nagłówka strony `--- ... ---`)   |
| `{{> cta}}`                   | wstawia `_src/partials/cta.html`                              |
| `{{galeria}}`, `{{wydarzenia}}` | lista zdjęć / wydarzeń z plików w `_src/data/`              |
| `{{!-- notatka --}}`          | komentarz tylko dla edytujących, nie trafia na stronę         |

Pełny opis jest na początku `build.js`.

## Do weryfikacji

Część treści to wartości przykładowe – przed publikacją sprawdź je z restauracją
(oznaczone `DO WERYFIKACJI` / `_uwaga`): nazwy i pojemności sal (`oferta.html`), zasady
zaliczki i rozliczania dzieci (`faq.html`), ceny wydarzeń (`wydarzenia.json`),
informacja o parkingu (`kontakt.html`).

## Licencja szablonu

Wygląd bazuje na darmowym szablonie „Yummy” od BootstrapMade –
[warunki licencji](https://bootstrapmade.com/license/).
