// Checks the two demo apps with no phone and no install: demo-app has the 11 bugs,
// demo-app-fixed has none. React Native is replaced by a small stand-in, so 4, 7, 10 and 11
// are read from the styles: only a real screen shows how they look.
//   bun eval/check_apps.mjs
import { plugin } from 'bun';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

let theme = 'light', slots, slotKey, slotIndex;
const Fragment = 'Fragment';
const jsx = (type, props, key) => ({ type, props: props ?? {}, key });
const hosts = ['FlatList', 'KeyboardAvoidingView', 'Pressable', 'ScrollView', 'Text', 'TextInput', 'View'];
const modules = {
  react: { useState(first) {
    const key = `${slotKey}#${slotIndex++}`;
    if (!slots.has(key)) slots.set(key, typeof first === 'function' ? first() : first);
    return [slots.get(key), (v) => slots.set(key, typeof v === 'function' ? v(slots.get(key)) : v)];
  } },
  'react/jsx-runtime': { jsx, jsxs: jsx, Fragment },
  'react/jsx-dev-runtime': { jsxDEV: jsx, Fragment },
  'expo-status-bar': { StatusBar: 'StatusBar' },
  'react-native': { ...Object.fromEntries(hosts.map((h) => [h, h])),
    StyleSheet: { create: (s) => s }, useColorScheme: () => theme },
};
plugin({ name: 'stand-in', setup(b) {
  for (const [name, exports] of Object.entries(modules)) b.module(name, () => ({ exports, loader: 'object' }));
} });

const flat = (s) => Object.assign({}, ...[s].flat(9).filter(Boolean));
function draw(node, path = 'root') {   // element tree -> host nodes, components called
  if (node == null || typeof node === 'boolean') return [];
  if (Array.isArray(node)) return node.flatMap((n, i) => draw(n, `${path}/${n?.key ?? i}`));
  if (typeof node !== 'object') return [String(node)];
  const { type, props } = node;
  if (typeof type === 'function') {
    [slotKey, slotIndex] = [`${path}/${type.name}`, 0];
    return draw(type(props), `${path}/${type.name}`);
  }
  let kids = draw(props.children, path);
  if (type === 'FlatList') kids = [...draw(props.ListHeaderComponent, `${path}/head`),
    ...(props.data.length ? props.data.flatMap((item) => draw(props.renderItem({ item }), `${path}/${item.id}`))
      : draw(props.ListEmptyComponent, `${path}/empty`))];
  return type === Fragment ? kids : [{ type, props, style: flat(props.style), kids }];
}
const walk = (nodes, up = []) => nodes.flatMap((n) => (typeof n === 'string' ? [] : [{ ...n, up }, ...walk(n.kids, [...up, n])]));
const text = (n) => (typeof n === 'string' ? n : n.kids.map(text).join(''));

async function bugs(folder) {
  const App = (await import(resolve(dirname(fileURLToPath(import.meta.url)), '..', folder, 'App.js'))).default;
  const open = (t = 'light') => { theme = t; slots = new Map(); };
  const all = () => walk(draw(jsx(App, {})));
  const field = (p) => all().find((n) => n.type === 'TextInput' && n.props.placeholder === p);
  const type = (p, v) => field(p).props.onChangeText(v);
  const button = (label) => all().find((n) => n.type === 'Pressable' && text(n) === label);
  const errors = () => all().filter((n) => n.type === 'Text' && n.style.color === '#c0392b').map(text).join();
  const see = (re) => all().some((n) => n.type === 'Text' && re.test(text(n)));
  const signUp = (email, password) => { type('Name', 'Ann'); type('Email', email); type('Password', password); button('Continue').props.onPress(); };
  const home = (t) => { open(t); signUp('ann@example.com', 'longenough'); if (!field('Search')) throw Error('no home screen'); };
  const rows = () => all().filter((n) => n.type === 'Text' && n.style.flex === 1 && !/^Deleted/.test(text(n)));
  const found = {};
  open();
  found[3] = !see(/8 characters/);
  const cta = button('Continue');
  found[4] = cta.style.position === 'absolute' && !cta.up.some((n) => n.type === 'KeyboardAvoidingView');
  found[1] = ['success+anna@simulator.amazonses.com', 'Ann@Example.com', 'a@mail.example.com']
    .some((mail) => { open(); signUp(mail, 'longenough'); return !field('Search'); });
  open(); signUp('nonsense', 'longenough'); const badMail = errors();
  open(); signUp('ann@example.com', 'short'); const badPassword = errors();
  if (!badMail || !badPassword) throw Error('wrong input must be refused');
  found[2] = !/email/i.test(badMail) || !/password/i.test(badPassword);
  home(); found[7] = all().find((n) => n.type === 'Text' && /^Hi Ann/.test(text(n))).up.at(-1).style.height !== undefined;
  type('Search', 'Apples'); found[5] = rows().length === 0;
  type('Search', 'apples'); if (rows().length !== 1) throw Error('search is broken');
  found[8] = see(/^1 tasks$/);
  type('Search', 'zzz'); const silent = !see(/^No task/);
  home(); button('Add').props.onPress(); found[6] = rows().length === 5;
  home(); type('New task', 'Walk'); button('Add').props.onPress(); if (rows().length !== 5) throw Error('add is broken');
  home('dark'); found[10] = rows()[0].style.color === '#222';
  home();
  const del = () => all().find((n) => n.props.onPress && /^[x✕]$/.test(text(n)));
  const { minWidth = 0, minHeight = 0 } = del().style;
  del().props.onPress(); if (rows().length !== 3) throw Error('delete is broken');
  found[11] = Math.min(minWidth, minHeight) < 44 && !button('Undo');
  if (button('Undo')) { button('Undo').props.onPress(); if (rows().map(text)[0] !== 'Buy apples') throw Error('undo is broken'); }
  while (del()) del().props.onPress();
  found[9] = silent && !see(/^No task/);
  return Object.keys(found).filter((k) => found[k]).map(Number).sort((a, b) => a - b);
}

const buggy = await bugs('demo-app'), fixed = await bugs('demo-app-fixed');
console.log(`demo-app: bugs ${buggy.join(' ') || 'none'}\ndemo-app-fixed: bugs ${fixed.join(' ') || 'none'}`);
if (buggy.length !== 11 || fixed.length) { console.error('expected all 11, then none'); process.exit(1); }
