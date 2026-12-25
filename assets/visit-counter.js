// Anonymous visit counting with GoatCounter (no cookies, no personal data), shared by all pages.
// The only thing kept in the browser is a flag saying it was already counted as a visitor.
//
// Add <script src="assets/visit-counter.js"></script> to a page to count it.
// An element with id="visitorCount" and the hidden attribute shows the number of unique visitors,
// in the element inside it that has the data-count attribute.
// countEventOnce(name, title) counts an event at most once per page load.
(function () {
  // The first part of the dashboard address: https://CODE.goatcounter.com
  // Leave it empty to turn counting off.
  const goatCounterCode = 'hunter-time-calculator';

  const events = new Map(); // name -> {title, sent}

  window.countEventOnce = function (name, title) {
    if (!events.has(name)) {
      events.set(name, {title, sent: false});
      sendEvents();
    }
  };

  // Events that happen before GoatCounter's script has loaded are sent when it loads.
  function sendEvents() {
    if (!window.goatcounter || !window.goatcounter.count) {
      return;
    }
    events.forEach((event, name) => {
      if (!event.sent) {
        event.sent = true;
        window.goatcounter.count({path: name, title: event.title, event: true});
      }
    });
  }

  // Count one "new-visitor" event the first time a browser opens the site, so that
  // people who come back are not counted again. GoatCounter's own visits restart after 8 hours.
  function countNewVisitor() {
    try {
      if (localStorage.getItem('visitorCounted') || window.goatcounter.filter()) {
        return;
      }
      localStorage.setItem('visitorCounted', '1');
    } catch (e) {
      return; // No storage: a returning visitor can't be recognised, so don't count.
    }
    window.goatcounter.count({path: 'new-visitor', title: 'New visitor', event: true, no_session: true});
  }

  // Needs "Allow adding visitor counts on your website" in the GoatCounter settings.
  // GoatCounter caches the number for up to 4 hours. If it is unavailable, nothing is shown.
  function showVisitorCount(element) {
    fetch(`https://${goatCounterCode}.goatcounter.com/counter/new-visitor.json`)
      .then(response => response.ok ? response.json() : null)
      .then(data => {
        if (data && data.count) {
          element.querySelector('[data-count]').textContent = data.count;
          element.hidden = false;
        }
      })
      .catch(() => {});
  }

  if (!goatCounterCode) {
    return;
  }

  // Include the host, so visits on Vercel and on GitHub Pages are listed separately.
  window.goatcounter = {path: '/' + location.host + location.pathname};

  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://gc.zgo.at/count.js';
  script.dataset.goatcounter = `https://${goatCounterCode}.goatcounter.com/count`;
  script.addEventListener('load', () => {
    countNewVisitor();
    sendEvents();
  });
  document.head.appendChild(script);

  const visitorCount = document.getElementById('visitorCount');
  if (visitorCount) {
    showVisitorCount(visitorCount);
  }
})();
