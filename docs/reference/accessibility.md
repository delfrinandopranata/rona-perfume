# Accessibility checklist

The checks are those of [The A11Y Project checklist](https://www.a11yproject.com/checklist/), read on 28 December 2026. Rona aims at WCAG 2.2, levels A and AA. Go through the list whenever a screen changes, in the shop and in the staff area.

The last column says how Rona checks an item today:

- **axe** · found by axe-core. It runs on every shop page at 320, 768 and 1440 pixels in Indonesian, Malay and English (`platform/tests/shop-browser.test.ts`), and on every staff page at 320 and 390 pixels in the same languages (`tests/acceptance/lib/screens.ts`). axe finds a part of all faults, so a pass is no proof on its own.
- **test** · a browser test checks it.
- **review** · a person looks at it when a screen changes. No test would notice a fault.
- **open** · not done or not proven yet.

## Content

| Check | WCAG | In Rona |
|---|---|---|
| Plain language, no idioms or complicated metaphors | 3.1.5 | review. **open**: no Indonesian or Malay speaker has read the texts |
| Buttons, links and labels have unique, clear words | 1.3.1 | axe finds missing names. Unclear ones: review |
| Text is aligned left | 1.4.8 | review |

## Global code

| Check | WCAG | In Rona |
|---|---|---|
| Valid HTML | 4.1.1 | review |
| `lang` on the `html` element | 3.1.1 | axe, test |
| A title of its own for each page | 2.4.2 | axe, test in the shop |
| Zoom is not switched off | 1.4.4 | axe |
| Landmarks mark the important regions | 4.1.2 | review |
| The content flows in a line | 2.4.3 | review. The order on the page is the order that is seen |
| No `autofocus` | 2.4.3 | test on every shop page. In the staff area: review. The only use is a field in a window that the person has just opened |
| A session can be extended | 2.2.1 | test. A sign-in that runs out covers the page and gives the form back afterwards |
| No tooltips from `title` | 4.1.2 | test on every shop page. In the staff area: review |

## Keyboard

| Check | WCAG | In Rona |
|---|---|---|
| Focus is visible | 2.4.7 | test in the shop, at every stop of a purchase by keyboard (`platform/tests/shop-reach.test.ts`). In the staff area: review |
| Focus order matches the layout | 1.3.2 | review |
| Nothing invisible takes the focus | 2.4.3 | axe in part, review |

## Images

| Check | WCAG | In Rona |
|---|---|---|
| Every `img` has `alt` | 1.1.1 | axe |
| Decorative images have an empty `alt` | 1.1.1 | review |
| Charts and other complex images have a text | 1.1.1 | review |
| Text inside an image is in its `alt` | 1.1.1 | review |

## Headings and lists

| Check | WCAG | In Rona |
|---|---|---|
| Headings introduce content | 2.4.6 | review |
| One `h1` for each page | 2.4.6 | test on every shop page. In the staff area: review |
| Headings follow a logical order | 2.4.6 | review |
| No level is skipped | 2.4.6 | test on every shop page. In the staff area: review |
| Lists use `ol`, `ul` or `dl` | 1.3.1 | axe checks their structure. Their use: review |

## Controls

| Check | WCAG | In Rona |
|---|---|---|
| Links use `a` | 1.3.1 | review |
| Links look like links | 1.4.1 | axe in part, review |
| Controls have a focus state | 2.4.7 | review |
| Buttons use `button` | 1.3.1 | review |
| A skip link that shows when focused | 2.4.1 | test in the shop. The staff area has one too |
| Links that open a new tab say so | G201 | review. The one link that does, to a marketplace's shipping label, says it |

## Tables

| Check | WCAG | In Rona |
|---|---|---|
| Tables hold tabular data | 1.3.1 | review |
| Header cells use `th`, with `scope` where needed | 4.1.1 | axe in part, review |
| Each table has a `caption` | 2.4.6 | The shared `Table` of the staff area takes one. On a phone it is drawn as cards, and a test checks that its parts keep their table roles |

## Forms

| Check | WCAG | In Rona |
|---|---|---|
| Every field has a label | 3.2.2 | axe |
| Groups use `fieldset` and `legend` | 1.3.1 | review |
| Fields use `autocomplete` | 1.3.5 | axe checks the values. Their use: test on every shop page, review in the staff area |
| Mistakes are listed after sending | 3.3.1 | test. A form with more than one gap lists them above, each leading to its field, in the shop and in the staff area |
| A mistake is tied to its field | 3.3.1 | review. The shared `Field` and `Fields` of the staff area do it, for tick boxes and groups too |
| Error, warning and success never rest on colour alone | 1.4.1 | review. Every state has words |

## Media

| Check | WCAG | In Rona |
|---|---|---|
| Nothing plays by itself | 1.4.2 | Rona has no video or audio. The opening scent never changes by itself: test |
| Media controls, pause, captions, transcripts | 1.3.1, 2.1.1, 1.2.2, 1.1.1 | Not needed while there is no media. Needed with the first video |
| Nothing can cause a seizure | 2.3.1 | review |

## Appearance and animation

| Check | WCAG | In Rona |
|---|---|---|
| Special modes, such as high contrast | 1.4.1 | test, in the shop and on four staff pages |
| Text at 200 percent | 1.4.4 | test in the shop, down to 320 pixels, and in the office pages. Elsewhere: review |
| Wider letters, words and lines | 1.4.12 | test in the shop at four widths (`platform/tests/shop-reach.test.ts`). In the staff area: review. The checklist has no line for it, WCAG 2.2 AA does |
| Related things stand close together | 1.3.3 | review |
| Colour is never the only sign | 1.4.1 | review |
| Instructions rest on more than sight or sound | 1.3.3 | review |
| A simple, consistent layout | 1.4.10 | review |
| Animations are subtle | 2.3.1 | review |
| Background video can be paused | 2.2.2 | Not needed, there is none |
| Everything obeys `prefers-reduced-motion` | 2.3.3 | One rule in `style.css` ends all motion. The browser tests run with it on |

## Colour contrast

| Check | WCAG | In Rona |
|---|---|---|
| Normal and large text | 1.4.3 | axe |
| Icons | 1.4.11 | review |
| Borders of fields | 1.4.11 | review. `edge` in `style.css` is dark enough for 3:1 on paper |
| Text over images | 1.4.3 | review, because axe can't judge it |
| `::selection` colours | 1.4.3 | Not needed, Rona uses the browser's own |

## Mobile and touch

| Check | WCAG | In Rona |
|---|---|---|
| Works in any orientation | 1.3.4 | test on every shop page and three staff pages. Nothing locks it |
| No horizontal scrolling | 1.4.10 | test, on every page above |
| Buttons and icons are easy to press | 2.5.5 | axe and test for the smallest size. Full finger width, 44 by 44, is tested on every shop page, on five staff pages and for five counter jobs. A link inside a sentence may be lower |
| Room between controls for scrolling | 2.4.1 | review |

## Not proven by any of this

Nobody has used the shop with a real screen reader yet. Requirement R011 waits for VoiceOver on an iPhone and TalkBack on an Android phone. See [the roadmap](../../ROADMAP.md).
