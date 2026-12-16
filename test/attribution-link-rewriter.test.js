/**
 * Testy jednostkowe tagu Attribution Link Rewriter. Uruchomienie: `npm test` (node --test, bez zależności).
 * Oczekiwane wartości v1/v2 odtwarzają scenariusze z arkusza testów oryginalnego wdrożenia.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const { createBrowser, runPage, params } = require('./harness');

const UTM_URL =
  'https://www.example-shop.pl/?utm_source=src&utm_medium=medium&utm_campaign=test&utm_term=kwrd&utm_content=ad';
const PLAY = 'https://play.google.com/store/apps/details?id=pl.example.shop';
const APPSTORE = 'https://apps.apple.com/pl/app/example-shop/id1000000001';
const GA_COOKIE = '_ga=GA1.2.1234567890.1700000000';

function browserWithGa(opts) {
  const b = createBrowser(opts);
  b.jar.set(GA_COOKIE);
  return b;
}

/* --------------------------------------------------------------------------
 * Mapowanie parametrów v1 / v2 (zgodność z arkuszem testów)
 * ------------------------------------------------------------------------ */
test.describe('mapowanie parametrów OneLink', () => {
  const common = {
    af_ad: 'ad',
    af_keywords: 'kwrd',
    af_channel: 'af_web_smartscript',
    af_sub1: 'src',
    af_sub2: 'medium|test',
    af_sub3: 'ad|kwrd',
    af_sub4: '1234567890.1700000000',
  };

  test('v1: pid = source, c = medium|campaign', () => {
    const { links } = runPage(browserWithGa(), { url: UTM_URL, links: [PLAY], config: { version: '"v1"' } });
    assert.ok(links[0].startsWith('https://example-shop.onelink.me/AbCd?'));
    assert.deepEqual(params(links[0]), { pid: 'src', c: 'medium|test', ...common });
  });

  test('v1: pid zostaje na pierwszej pozycji (podmiana w miejscu)', () => {
    const { links } = runPage(browserWithGa(), { url: UTM_URL, links: [PLAY] });
    assert.match(links[0], /\/AbCd\?pid=src&c=medium%7Ctest&/);
  });

  test('v2: grupowanie media source', () => {
    const { links } = runPage(browserWithGa(), { url: UTM_URL, links: [PLAY], config: { version: '"v2"' } });
    assert.deepEqual(params(links[0]), { pid: 'Pozostałe', c: 'Pozostałe', ...common });
  });

  test('v2: grupy dla znanych źródeł', () => {
    const cases = {
      retargeting_a: 'Remarketing zewnętrzny',
      retargeting_b: 'Remarketing zewnętrzny',
      display_a: 'Display',
      webpush_a: 'Web push',
      partner_a: 'Afiliacja',
      newsletter: 'Pozostałe',
    };
    for (const [source, group] of Object.entries(cases)) {
      const url = `https://www.example-shop.pl/?utm_source=${source}&utm_medium=x`;
      const { links } = runPage(createBrowser(), { url, links: [PLAY], config: { version: '"v2"' } });
      assert.equal(params(links[0]).pid, group, `source=${source}`);
    }
  });

  test('v2: wyszukiwarka — organic osobno, płatne osobno', () => {
    const cases = {
      'utm_source=google&utm_medium=organic': 'Organic',
      'utm_source=bing&utm_medium=organic': 'Organic',
      'utm_source=google&utm_medium=cpc': 'Wyszukiwarka płatna',
      'gclid=G1': 'Wyszukiwarka płatna',
    };
    for (const [query, group] of Object.entries(cases)) {
      const url = `https://www.example-shop.pl/?${query}`;
      const { links } = runPage(createBrowser(), { url, links: [PLAY], config: { version: '"v2"' } });
      assert.equal(params(links[0]).pid, group, query);
    }
  });

  test('druga marka: wybór OneLinka po hostname', () => {
    const b = createBrowser({ hostname: 'www.example-outlet.pl' });
    const { links } = runPage(b, { url: 'https://www.example-outlet.pl/?utm_source=a&utm_medium=b', links: [PLAY] });
    assert.ok(links[0].startsWith('https://example-outlet.onelink.me/EfGh?'));
  });

  test('isRetargeting dokleja is_retargeting=true', () => {
    const { links } = runPage(createBrowser(), { url: UTM_URL, links: [PLAY], config: { isRetargeting: 'true' } });
    assert.equal(params(links[0]).is_retargeting, 'true');
  });
});

/* --------------------------------------------------------------------------
 * Parser źródła ruchu
 * ------------------------------------------------------------------------ */
test.describe('parser źródła ruchu', () => {
  const host = 'https://www.example-shop.pl/';
  const cases = [
    { name: 'gclid', url: host + '?gclid=ABC', ref: '', source: 'google', medium: 'cpc' },
    { name: 'dclid', url: host + '?dclid=DC', ref: '', source: 'dfa', medium: 'cpm' },
    { name: 'fbclid', url: host + '?fbclid=FB', ref: '', source: 'facebook', medium: 'cpc' },
    { name: 'organic google', url: host, ref: 'https://www.google.com/', source: 'google', medium: 'organic' },
    { name: 'referral', url: host, ref: 'https://blog.example.com/post', source: 'blog.example.com', medium: 'referral' },
    { name: 'direct', url: host, ref: '', source: 'direct', medium: '(none)' },
    { name: 'wewnętrzny referrer', url: host + 'damskie', ref: host, source: 'direct', medium: '(none)' },
    { name: 'utm ma pierwszeństwo przed gclid', url: host + '?utm_source=x&utm_medium=y&gclid=G', ref: '', source: 'x', medium: 'y' },
  ];
  for (const c of cases) {
    test(c.name, () => {
      const { api } = runPage(createBrowser(), { url: c.url, referrer: c.ref });
      const data = api.parser.getData(c.url, c.ref);
      assert.equal(data.source, c.source);
      assert.equal(data.medium, c.medium);
    });
  }

  test('clickid: gclid > dclid > fbclid', () => {
    const { api } = runPage(createBrowser());
    assert.equal(api.parser.parseClickID(host + '?fbclid=F&dclid=D&gclid=G'), 'G');
    assert.equal(api.parser.parseClickID(host + '?fbclid=F&dclid=D'), 'D');
    assert.equal(api.parser.parseClickID(host), '');
  });

  test('campaign domyślnie (not set)', () => {
    const { api } = runPage(createBrowser());
    assert.equal(api.parser.parseCampaign(host), '(not set)');
  });

  test('client id z cookie _ga (GA4 i UA)', () => {
    const b = createBrowser();
    b.jar.set('_ga=GA1.1.111.222');
    const { api } = runPage(b);
    assert.equal(api.parser.getClientID(), '111.222');
  });

  test('zniekształcony %-encoding nie wywraca tagu', () => {
    const url = host + '?utm_source=%E0%A4%A&utm_medium=x';
    const { links } = runPage(createBrowser(), { url, links: [PLAY] });
    assert.ok(links[0].includes('onelink.me'));
  });

  test('+ w parametrze dekodowany jako spacja', () => {
    const { api } = runPage(createBrowser());
    assert.equal(api.helper.getParam('utm_campaign', host + '?utm_campaign=black+friday'), 'black friday');
  });
});

/* --------------------------------------------------------------------------
 * Gdzie skrypt NIE podmienia linków
 * ------------------------------------------------------------------------ */
test.describe('warunki pominięcia', () => {
  test('desktop: linki bez zmian', () => {
    const { links } = runPage(createBrowser({ mobile: false }), { url: UTM_URL, links: [PLAY, APPSTORE] });
    assert.deepEqual(links, [PLAY, APPSTORE]);
  });

  test('desktop + testing: podmiana dla testów', () => {
    const { links } = runPage(createBrowser({ mobile: false }), {
      url: UTM_URL,
      links: [PLAY],
      config: { testing: 'true' },
    });
    assert.ok(links[0].includes('onelink.me'));
  });

  test('ruch z Facebooka: linki bez zmian (regresja TypeError z oryginału)', () => {
    const { links } = runPage(createBrowser(), { url: 'https://www.example-shop.pl/?fbclid=X', links: [PLAY] });
    assert.deepEqual(links, [PLAY]);
  });

  test('wejście z OneLinka (af_redirect): linki bez zmian', () => {
    const { links } = runPage(createBrowser(), {
      url: 'https://www.example-shop.pl/?af_redirect=true&utm_source=a',
      links: [PLAY],
    });
    assert.deepEqual(links, [PLAY]);
  });

  test('podmienia tylko linki do sklepów i OneLink', () => {
    const other = 'https://www.example-shop.pl/regulamin';
    const { links } = runPage(createBrowser(), { url: UTM_URL, links: [other, APPSTORE, 'https://example-shop.onelink.me/AbCd/banner'] });
    assert.equal(links[0], other);
    assert.ok(links[1].startsWith('https://example-shop.onelink.me/AbCd?'));
    assert.ok(links[2].startsWith('https://example-shop.onelink.me/AbCd?'));
  });

  test('ponowne uruchomienie (trigger mobile_app_banner) jest idempotentne', () => {
    const b = browserWithGa();
    const first = runPage(b, { url: UTM_URL, links: [PLAY] }).links[0];
    const second = runPage(b, { url: UTM_URL, links: [first] }).links[0];
    assert.equal(second, first);
  });
});

/* --------------------------------------------------------------------------
 * Enkodowanie i limity długości
 * ------------------------------------------------------------------------ */
test.describe('enkodowanie i limity', () => {
  test('kampania ze spacją, % i & przechodzi bez uszkodzenia linku', () => {
    const campaign = '$ CZ DSA (ROAS 1000%) & more';
    const url = 'https://www.example-shop.pl/?utm_source=google&utm_medium=cpc&utm_campaign=' + encodeURIComponent(campaign);
    const { links } = runPage(createBrowser(), { url, links: [PLAY] });
    const p = params(links[0]);
    assert.equal(p.c, 'cpc|' + campaign);
    assert.equal(p.af_sub2, 'cpc|' + campaign);
  });

  test('znaki niedozwolone w pid zamieniane na _, af_sub1 bez zmian', () => {
    const source = 'a/b<c>d*e&f?g\\h';
    const url = 'https://www.example-shop.pl/?utm_medium=m&utm_source=' + encodeURIComponent(source);
    const { links } = runPage(createBrowser(), { url, links: [PLAY] });
    const p = params(links[0]);
    assert.equal(p.pid, 'a_b_c_d_e_f_g_h');
    assert.equal(p.af_sub1, source);
  });

  test('c ucinane do 100 znaków, pid do 50', () => {
    const long = 'x'.repeat(300);
    const url = `https://www.example-shop.pl/?utm_source=${long}&utm_medium=m&utm_campaign=${long}`;
    const { links } = runPage(createBrowser(), { url, links: [PLAY] });
    const p = params(links[0]);
    assert.equal(p.c.length, 100);
    assert.equal(p.pid.length, 50);
    assert.equal(p.af_sub1.length, 100);
  });

  test('gclid trafia do af_sub3 (regresja brakującego return)', () => {
    const { links } = runPage(createBrowser(), { url: 'https://www.example-shop.pl/?gclid=GCLID123', links: [PLAY] });
    assert.equal(params(links[0]).af_sub3, 'GCLID123');
  });

  test('brak ad i keyword: af_sub3 pominięty zamiast "null|null"', () => {
    const { links } = runPage(createBrowser(), { url: 'https://www.example-shop.pl/?utm_source=a&utm_medium=b', links: [PLAY] });
    assert.equal(params(links[0]).af_sub3, undefined);
  });
});

/* --------------------------------------------------------------------------
 * Wybór źródła (last non-direct click) — sekwencje odsłon w jednej „przeglądarce”
 * ------------------------------------------------------------------------ */
test.describe('wybór źródła: last non-direct click', () => {
  const HOST = 'https://www.example-shop.pl/';
  const paid = HOST + '?gclid=G1';
  const newSession = (b) => b.jar.store.delete('_smsess');

  function visit(b, url, referrer = '') {
    return runPage(b, { url, referrer, links: [PLAY] });
  }

  test('wejście direct w nowej sesji nie nadpisuje płatnego', () => {
    const b = createBrowser();
    visit(b, paid);
    newSession(b);
    const { links } = visit(b, HOST);
    assert.equal(params(links[0]).pid, 'google');
  });

  test('organic nadpisuje płatny', () => {
    const b = createBrowser();
    visit(b, paid);
    newSession(b);
    const { links } = visit(b, HOST, 'https://www.google.com/');
    assert.equal(params(links[0]).c, 'organic|(not set)');
  });

  test('nawigacja wewnętrzna w tej samej sesji zachowuje źródło', () => {
    const b = createBrowser();
    visit(b, paid);
    const { links } = visit(b, HOST + 'damskie', HOST);
    assert.equal(params(links[0]).pid, 'google');
  });

  test('pierwsza odsłona bez zapisanych danych jest zapisana jako direct', () => {
    const { links } = visit(createBrowser(), HOST);
    assert.equal(params(links[0]).pid, 'direct');
  });
});

/* --------------------------------------------------------------------------
 * Storage
 * ------------------------------------------------------------------------ */
test.describe('storage', () => {
  // _smsc w cookie jest zakodowane (encodeURIComponent), więc testy je dekodują
  const storedCookie = (b) => JSON.parse(decodeURIComponent(b.jar.store.get('_smsc')));

  test('cookie _smsc na domenie najwyższego poziomu', () => {
    const b = createBrowser({ hostname: 'www.example-shop.pl' });
    runPage(b, { url: 'https://www.example-shop.pl/?utm_source=a&utm_medium=b' });
    assert.equal(storedCookie(b).source, 'a');
    assert.equal(b.jar.lastDomain, 'example-shop.pl');
  });

  test('localStorage zamiast cookie', () => {
    const b = createBrowser();
    runPage(b, { url: 'https://www.example-shop.pl/?utm_source=a&utm_medium=b', config: { storage: '"localStorage"' } });
    assert.equal(JSON.parse(b.localStorageData.get('_smsc')).source, 'a');
    assert.equal(b.jar.store.has('_smsc'), false);
  });

  test('zablokowany localStorage: fallback na cookie, bez wyjątku', () => {
    const b = createBrowser();
    b.localStorageThrows = true;
    const { links } = runPage(b, {
      url: 'https://www.example-shop.pl/?utm_source=a&utm_medium=b',
      links: [PLAY],
      config: { storage: '"localStorage"' },
    });
    assert.equal(params(links[0]).pid, 'a');
    assert.equal(storedCookie(b).source, 'a');
  });

  test('zablokowany localStorage: kolejna odsłona czyta źródło z cookie', () => {
    const b = createBrowser();
    b.localStorageThrows = true;
    const config = { storage: '"localStorage"' };
    runPage(b, { url: 'https://www.example-shop.pl/?utm_source=a&utm_medium=b', config });
    b.jar.store.delete('_smsess');
    const { links } = runPage(b, { url: 'https://www.example-shop.pl/', links: [PLAY], config });
    assert.equal(params(links[0]).pid, 'a');
  });

  test('średnik w UTM nie ucina zapisanego cookie', () => {
    const b = createBrowser();
    runPage(b, { url: 'https://www.example-shop.pl/?utm_source=a&utm_medium=cpc&utm_campaign=x%3By' });
    b.jar.store.delete('_smsess');
    const { links } = runPage(b, { url: 'https://www.example-shop.pl/', links: [PLAY] });
    assert.equal(params(links[0]).c, 'cpc|x;y');
  });

  test('GA client id doczytany przy kolejnej odsłonie, gdy _ga powstało później', () => {
    const b = createBrowser();
    runPage(b, { url: UTM_URL, links: [PLAY] });
    b.jar.set(GA_COOKIE);
    const { links } = runPage(b, { url: 'https://www.example-shop.pl/damskie', referrer: 'https://www.example-shop.pl/', links: [PLAY] });
    assert.equal(params(links[0]).af_sub4, '1234567890.1700000000');
  });

  test('uszkodzony JSON w _smsc nie wywraca tagu', () => {
    const b = createBrowser();
    b.jar.set('_smsc={broken');
    b.jar.set('_smsess=true');
    const { links } = runPage(b, { url: 'https://www.example-shop.pl/', links: [PLAY] });
    assert.equal(params(links[0]).pid, 'direct');
  });

  test('produkcja nie loguje do konsoli', () => {
    const { logs } = runPage(createBrowser(), { url: UTM_URL, links: [PLAY] });
    assert.deepEqual(logs, []);
  });
});
