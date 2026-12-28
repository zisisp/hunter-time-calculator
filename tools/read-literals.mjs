// Reads a JavaScript module as TEXT and returns the plain data it exports.
// Nothing from the downloaded file is ever executed: only literals are evaluated from its syntax tree.
import { parse } from 'acorn';

export function readLiterals(source, { all = false } = {}) {
  const ast = parse(source, { ecmaVersion: 'latest', sourceType: 'module' });
  const vars = new Map();
  const value = n => {
    switch (n.type) {
      case 'Literal': return n.value;
      case 'TemplateLiteral':
        if (n.expressions.length) break;
        return n.quasis[0].value.cooked;
      case 'UnaryExpression': {
        const v = value(n.argument);
        if (n.operator === '-') return -v;
        if (n.operator === '!') return !v;
        if (n.operator === 'void') return undefined;
        break;
      }
      case 'ArrayExpression':
        return n.elements.flatMap(e => e === null ? [null] : e.type === 'SpreadElement' ? value(e.argument) : [value(e)]);
      case 'ObjectExpression': {
        const o = {};
        for (const p of n.properties) {
          if (p.type === 'SpreadElement') { Object.assign(o, value(p.argument)); continue; }
          const k = p.computed ? value(p.key) : (p.key.name ?? String(p.key.value));
          Object.defineProperty(o, k, { value: value(p.value), enumerable: true, configurable: true, writable: true });
        }
        return o;
      }
      case 'Identifier': if (vars.has(n.name)) return vars.get(n.name);
    }
    throw new Error(`not a literal: ${n.type}`);
  };
  const out = {};
  for (const s of ast.body) {
    if (s.type === 'VariableDeclaration') {
      for (const d of s.declarations) { try { vars.set(d.id.name, value(d.init)); } catch { /* not plain data */ } }
    } else if (s.type === 'ExportNamedDeclaration') {
      for (const x of s.specifiers) if (vars.has(x.local.name)) out[x.exported.name ?? x.exported.value] = vars.get(x.local.name);
    }
  }
  return all ? [...vars.values()] : out; // all: every plain value at the top level, for tables that are not exported
}
