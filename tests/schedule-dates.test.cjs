const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const scheduleSource = fs.readFileSync(path.join(__dirname, '../js/schedule.js'), 'utf8');

function createElement() {
  return {
    children: [],
    attributes: {},
    addEventListener() {},
    setAttribute(name, value) { this.attributes[name] = value; },
    append(...children) { this.children.push(...children); },
    appendChild(child) { this.append(child); }
  };
}

for (const timeZone of ['America/Santiago', 'Europe/Madrid']) {
  test(`Schedule preserves calendar dates in ${timeZone}`, () => {
    const previousTimeZone = process.env.TZ;
    process.env.TZ = timeZone;
    try {
      const container = createElement();
      const context = vm.createContext({
        document: { createElement, addEventListener() {}, getElementById: () => container },
        localStorage: { getItem: () => 'es' },
        t: key => key
      });
      vm.runInContext(scheduleSource, context);
      context.renderSchedule({ '2026-12-11': [], '2026-12-13': [] });

      const [tabList] = container.children;
      const [friday, sunday] = tabList.children;
      assert.match(friday.innerHTML, /VIERNES<\/span>.*11 DIC/);
      assert.match(friday.attributes['aria-label'], /VIERNES.*11 DE DICIEMBRE/);
      assert.match(sunday.innerHTML, /DOMINGO<\/span>.*13 DIC/);
      assert.match(sunday.attributes['aria-label'], /DOMINGO.*13 DE DICIEMBRE/);
    } finally {
      if (previousTimeZone === undefined) delete process.env.TZ;
      else process.env.TZ = previousTimeZone;
    }
  });
}
