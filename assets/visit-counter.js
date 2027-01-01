(function () {
  const goatCounterCode = 'hunter-time-calculator';

  const events = new Map();

  window.countEventOnce = function (name, title) {
    if (!events.has(name)) {
      events.set(name, {title, sent: false});
      sendEvents();
    }
  };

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

  function countNewVisitor() {
    try {
      if (localStorage.getItem('visitorCounted') || window.goatcounter.filter()) {
        return;
      }
      localStorage.setItem('visitorCounted', '1');
    } catch (e) {
      return;
    }
    window.goatcounter.count({path: 'new-visitor', title: 'New visitor', event: true, no_session: true});
  }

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
