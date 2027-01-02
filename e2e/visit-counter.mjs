export const visitCounter = (count) => ({
  'https://gc.zgo.at/count.js': { contentType: 'text/javascript', body: 'window.sent = []; Object.assign(window.goatcounter, { filter: () => false, count: (x) => window.sent.push(x) });' },
  'https://hunter-time-calculator.goatcounter.com/counter/': { headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify({ count }) },
});

export const sentTo = (page) => page.evaluate(() => window.sent.map((x) => x.path));
