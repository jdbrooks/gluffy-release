import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRichText, sanitizeRichText, setRichText, applyInlineFormat, formatRichTextRange, layoutRichText } from '../src/richtext.js';
import { createDocument, addShape, findObject, serializeDocument } from '../src/document.js';

const textOf = runs => runs.map(run => run.text).join('');
test('mixed inline formats inherit and reset without flattening adjacent text', () => {
  const runs = parseRichText('<p style="text-align:center;font-size:18px;color:#123456">Plain <b>bold <i>both</i></b> end <u>under</u><s>strike</s></p>');
  assert.equal(textOf(runs), 'Plain bold both end understrike');
  assert.deepEqual(runs.map(run => [run.text, run.bold, run.italic]), [['Plain ',false,false],['bold ',true,false],['both',true,true],[' end ',false,false],['under',false,false],['strike',false,false]]);
  assert.equal(runs[4].underline, true); assert.equal(runs[5].strike, true);
  assert.ok(runs.every(run => run.fontSize === 18 && run.color === '#123456' && run.align === 'center'));
});

test('paragraphs, explicit line breaks, entities and literal whitespace remain text', () => {
  const runs = parseRichText('<div>A &amp; &lt;b&gt;&#x1f600;\n<b>B</b></div><p>C<br>D<br/></p>');
  assert.equal(textOf(runs), 'A & <b>😀\nB\nC\nD\n');
  assert.equal(runs.filter(run => run.break).length, 3);
  assert.equal(textOf(parseRichText(sanitizeRichText('<p>One</p><p>Two</p>'))), 'One\nTwo');
  for(const html of ['<p></p><p>A</p>','<p>A</p><p></p>','<p>A</p><p></p><p>B</p>']) {
    assert.equal(textOf(parseRichText(sanitizeRichText(html))),textOf(parseRichText(html)));
  }
  const mixed = sanitizeRichText('<p style="text-align:left">One</p><p style="text-align:right">Two</p>');
  assert.match(mixed, /<p style="text-align:left;">/); assert.match(mixed, /<p style="text-align:right;">/);
  assert.equal(parseRichText(mixed).at(-1).align,'right');
});

test('sanitizer removes active resources and unsafe style or link attributes', () => {
  const source = '<p onclick="alert(1)">Safe<script>alert(1)</script><style>evil</style><svg><text>hidden</text></svg><img src="https://example.com/leak"><span style="font-family:url(https://bad);font-size:999999px;color:url(https://bad);background:red;"> text</span><a href="javascript:alert(1)">bad</a><a href="https://example.com/path?q=1&amp;x=2" target="_blank">ok</a></p>';
  const safe = sanitizeRichText(source);
  assert.equal(textOf(parseRichText(safe)), 'Safe textbadok');
  assert.doesNotMatch(safe, /script|onclick|<svg|<img|background|javascript|url\(/i);
  assert.equal(parseRichText(safe).at(-1).link, 'https://example.com/path?q=1&x=2');
  assert.equal(sanitizeRichText(safe), safe);
});

test('allowed link schemes and bounded style values are explicit', () => {
  const runs = parseRichText('<a href="mailto:person@example.com"><span style="font-family:Verdana;font-size:12pt;color:rgb(1, 2, 3);font-weight:700;font-style:italic;text-decoration:underline line-through">Mail</span></a><a href="http://example.com">HTTP</a><a href="data:text/html,evil">data</a>');
  assert.equal(runs[0].link, 'mailto:person@example.com'); assert.equal(runs[0].fontSize, 16);
  assert.equal(runs[0].fontFamily, 'Verdana'); assert.equal(runs[0].bold, true); assert.equal(runs[0].italic, true);
  assert.equal(runs[0].underline, true); assert.equal(runs[0].strike, true);
  assert.equal(runs[1].link, 'http://example.com');
  assert.equal(runs.at(-1).link, undefined);
});

test('formatting preserves explicit HTTP links and rejects disguised or active URLs', () => {
  const changed = parseRichText(formatRichTextRange('<a href="http://example.com/path?q=one%20two">HTTP</a>', 0, 4, { fontSize: 24 }));
  assert.equal(changed[0].link, 'http://example.com/path?q=one%20two');
  assert.equal(changed[0].fontSize, 24);
  for (const link of ['javascript:alert(1)','data:text/html,evil','//example.com','https:\u200b//example.com','https://example.com/\u202eevil','https://example.com/%0Aevil','https://example.com/%E2%80%8Bevil','java&#x73;cript:alert(1)','ｈｔｔｐ://example.com']) {
    const html = `<a href="${link}">unsafe</a>`;
    assert.equal(parseRichText(html)[0].link, undefined, link);
  }
});

test('selected text formats across existing runs while surrounding text keeps its styles', () => {
  const source = '<p>start <b>middle</b> end</p>';
  const formatted = formatRichTextRange(source, 3, 10, { italic: true, color: '#ff0000' });
  const runs = parseRichText(formatted);
  assert.equal(textOf(runs), 'start middle end');
  assert.deepEqual(runs.map(run => [run.text, run.bold, run.italic]), [['sta',false,false],['rt ',false,true],['midd',true,true],['le',true,false],[' end',false,false]]);
  assert.equal(runs[1].color, '#ff0000'); assert.equal(runs[0].color, '#314d53');
  const cleared = parseRichText(formatRichTextRange('<a href="https://example.com">linked</a>', 1, 4, { link: null, bold: true }));
  assert.equal(cleared[1].text, 'ink'); assert.equal(cleared[1].link, undefined); assert.equal(cleared[0].link, 'https://example.com');
});

test('inline selections crossing breaks preserve the breaks and accept UTF-16 DOM offsets', () => {
  const formatted = parseRichText(formatRichTextRange('<p>A😀<br>B</p>', 1, 4, { underline: true }));
  assert.equal(textOf(formatted), 'A😀\nB');
  assert.equal(formatted.find(run => run.text === '😀').underline, true);
  assert.equal(formatted.at(-1).underline, true);
});

test('formatting rejects prototype, unsupported keys and invalid numeric ranges', () => {
  for (const patch of [{ fontSize: NaN }, { fontSize: Infinity }, { fontSize: -1 }, { color: 'url(https://bad)' }, { link: 'javascript:alert(1)' }, JSON.parse('{"__proto__":{"evil":true}}'), Object.create({bold:true})]) {
    assert.throws(() => formatRichTextRange('abc', 0, 1, patch), /format|font|unsafe/i);
  }
  assert.throws(() => formatRichTextRange('abc', -1, 2, { bold: true }), /range/i);
  assert.throws(() => formatRichTextRange('abc', 0, 4, { bold: true }), /range/i);
  assert.equal(applyInlineFormat(null, { bold: true }), false);
  assert.equal(Object.prototype.evil, undefined);
});

test('setRichText changes only the requested label HTML on an imported supported object', () => {
  const doc = createDocument(), id = addShape(doc, 'rect', { text: 'Before' });
  const raw = findObject(doc, id), label = raw.children[0];
  doc.future = { keep: [1,2,3] }; raw.future = { keep: true }; label.graphic.Text.future = { preserve: 'metadata' };
  const before = structuredClone(doc);
  const safe = setRichText(doc, id, '<p>After <b>bold</b><img src="https://bad"></p>');
  before.stage.objects[0].children[0].graphic.Text.html = safe;
  assert.deepEqual(doc, before);
  assert.equal(textOf(parseRichText(findObject(doc,id).children[0].graphic.Text.html)), 'After bold');
});

test('rich text rejects locked shapes, labels, layers and unsupported ancestors atomically', () => {
  for (const lock of ['shape','label','layer','ancestor','unsupported']) {
    const doc = createDocument(), id = addShape(doc,'rect',{ text:'Before' }), raw = findObject(doc,id);
    if (lock === 'shape') raw.lockShape = true;
    if (lock === 'label') raw.children[0].lockShape = true;
    if (lock === 'layer') doc.stage.layers[0].locked = true;
    if (['ancestor','unsupported'].includes(lock)) { doc.stage.objects=[]; doc.stage.objects.push({ id:100, uid:lock==='ancestor'?'gluffy:object/shape.basic.basic_v1.default.group':'future.group', graphic:null, children:[raw], lockShape:lock==='ancestor' }); }
    const before=serializeDocument(doc);
    assert.throws(() => setRichText(doc,id,'<b>changed</b>'), /locked|read-only/i);
    assert.equal(serializeDocument(doc),before);
  }
});

test('rich text adds a native label when needed and accepts supported grouped children', () => {
  const doc=createDocument(), id=addShape(doc,'rect'); findObject(doc,id).children=[];
  const raw=doc.stage.objects.pop(); doc.stage.objects.push({id:100,uid:'gluffy:object/shape.basic.basic_v1.default.group',graphic:null,children:[raw]});
  setRichText(doc,id,'<strong>New label</strong>');
  const label=findObject(doc,id).children[0]; assert.equal(label.graphic.type,'Text'); assert.notEqual(label.id,id);
  assert.equal(parseRichText(label.graphic.Text.html)[0].bold,true);
  const before=serializeDocument(doc); assert.throws(()=>setRichText(doc,100,'group'),/inside this group/i); assert.equal(serializeDocument(doc),before);
});

test('wrapping, mixed font metrics, alignment and explicit breaks produce finite baseline geometry', () => {
  const runs=parseRichText('<p><b>AB</b> CD<br><span style="font-size:24px">E</span></p>');
  const layout=layoutRichText(runs,{width:35,height:120,align:'center',verticalAlign:'bottom',measureText:(text,style)=>({width:text.length*style.fontSize/2})});
  assert.ok(layout.lines.length>=3); assert.equal(layout.overflow,false);
  assert.equal(layout.lines.at(-1).height,30);
  assert.equal(layout.lines.at(-1).y+layout.lines.at(-1).height,120);
  for(const line of layout.lines) for(const run of line.runs) assert.ok([run.x,run.y,run.width,run.height].every(Number.isFinite));
  assert.ok(layout.lines[0].runs[0].bold);
});

test('layout handles long words and rejects unsafe dimensions without exposing paint URLs', () => {
  const layout=layoutRichText([{text:'abcdefghijk',fontSize:16,color:'url(https://bad)'}],{width:20,height:10});
  assert.ok(layout.lines.length>1); assert.equal(layout.overflow,true); assert.equal(layout.lines[0].runs[0].color,'#314d53');
  for(const width of [NaN,Infinity,-1,0]) assert.throws(()=>layoutRichText([],{width}),/dimensions/i);
  assert.throws(()=>layoutRichText([{text:'x',fontSize:Infinity}]),/dimensions/i);
  assert.throws(()=>parseRichText('x'.repeat(100001)),/100,000/);
  assert.throws(()=>parseRichText('<span>'.repeat(102)+'x'+'</span>'.repeat(102)),/deeply/);
});
