#!/usr/bin/env node
"use strict";

// Regression tests for the GEOBOARD calculation and dynamic Excel view numbering.
// Run from the project root with: node tests/geoboard-regression.js
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");
const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
assert.ok(scriptMatch, "The application inline script must exist");
const appScript = scriptMatch[1];
const start = appScript.indexOf("const FIGURES = [");
const end = appScript.indexOf("\nfunction buildCurrentShield(m)", start);
assert.ok(start >= 0 && end > start, "Could not locate the GEOBOARD calculation source");
const calculationSource = appScript.slice(start, end);

const context = vm.createContext({});
vm.runInContext(`${calculationSource}
function sourceId(pattern){
  return FIGURES.findIndex((figure,index)=>geoboardPatternKey(index)===pattern);
}
function patterns(shield){
  return shield.positions.map(id=>geoboardPatternKey(id).replace(/-/g,""));
}
globalThis.testResults={
  caseCode3:{
    shield:buildGeoBoardShield(["2-1-1-1","2-2-1-2","2-2-1-1","1-1-2-2"].map(sourceId)),
    view:geoboardViewFor(3)
  },
  caseCode5:{
    shield:buildGeoBoardShield(["1-1-1-1","2-1-1-1","2-2-2-2","2-1-2-1"].map(sourceId)),
    view:geoboardViewFor(5)
  },
  views:Array.from({length:16},(_,index)=>geoboardViewFor(index+1))
};`, context);
const result = JSON.parse(JSON.stringify(context.testResults));

const expectedCode3 = [
  "2211","1122","2221","1221","1112","1212","2121","1111",
  "1222","2122","1212","1122","2112","2221","2111","2212"
];
const expectedCode5 = [
  "1222","1121","1122","1121","1222","2121","2121","2221",
  "1121","2122","1221","2112","1111","2111","2222","2121"
];
const expectedOrderCode3 = [6,5,4,3,2,1,16,15,10,9,8,7,12,11,13,14];
const expectedOrderCode5 = [4,3,2,1,16,15,14,13,8,7,6,5,10,9,11,12];

assert.equal(result.caseCode3.shield.geoboard.startCode, 3);
assert.deepEqual(result.caseCode3.view.order, expectedOrderCode3,
  "The Excel reference arrangement for code 3 must be preserved");
assert.deepEqual(result.caseCode5.view.order, expectedOrderCode5,
  "For code 5, the Excel house labels must rotate with the starting figure");
assert.equal(result.caseCode5.shield.geoboard.startCode, 5);

// Recalculate the figure patterns in the same isolated source context.
vm.runInContext(`globalThis.testPatterns={
  code3:patterns(testResults.caseCode3.shield),
  code5:patterns(testResults.caseCode5.shield)
};`, context);
const actualPatterns = JSON.parse(JSON.stringify(context.testPatterns));
assert.deepEqual(actualPatterns.code3, expectedCode3, "Code 3 figure sequence must match the Excel reference");
assert.deepEqual(actualPatterns.code5, expectedCode5, "Code 5 figure sequence must match the Chelsea–Aston Villa Excel capture");

// Every starting code must produce a complete 1..16 order and a one-to-one grid layout.
for (const [index, view] of result.views.entries()) {
  const code = index + 1;
  assert.deepEqual([...view.order].sort((a,b)=>a-b), Array.from({length:16},(_,i)=>i+1),
    `House order must be a permutation for starting code ${code}`);
  const coords = view.order.map(house => view.layout[house].join(","));
  assert.equal(new Set(coords).size, 16, `Grid coordinates must be unique for starting code ${code}`);
}
assert.deepEqual(result.caseCode5.view.layout[4], [1,1], "Code 5 house 4 should occupy the first Excel grid cell");
assert.deepEqual(result.caseCode5.view.layout[1], [1,4], "Code 5 house 1 should occupy the fourth Excel grid cell");
assert.deepEqual(result.caseCode5.view.layout[16], [1,5], "Code 5 house 16 should occupy the fifth Excel grid cell");

const renderStart = appScript.indexOf("function renderShield(){");
const renderEnd = appScript.indexOf("function bar(", renderStart);
assert.ok(renderStart >= 0 && renderEnd > renderStart, "Could not locate renderShield()");
const renderSource = appScript.slice(renderStart, renderEnd);
assert.match(renderSource, /geoboardViewFor\(sh\.geoboard\.startCode\)/,
  "The interactive renderer must derive its layout from the starting code");
assert.match(renderSource, /geoView\.layout\[h\.n\]/,
  "The interactive renderer must place each displayed house at its dynamic Excel coordinate");

// Exercise the actual HTML renderer with a tiny DOM stub, using the code-5 Excel sample.
vm.runInContext(`
let DB={settings:{shieldLayout:"geoboard"}};
let currentShield=buildGeoBoardShield(["1-1-1-1","2-1-1-1","2-2-2-2","2-1-2-1"].map(sourceId));
function figRomanHTML(id){return \`<span data-pattern="\${geoboardPatternKey(id).replace(/-/g,"")}"></span>\`;}
function figHTML(id){return figRomanHTML(id);}
function showLatin(){return false;}
const outputBox={innerHTML:""};
const document={getElementById(){return outputBox;}};
${renderSource}
renderShield();
globalThis.renderedShieldHtml=outputBox.innerHTML;
`, context);
const renderedCells = [...context.renderedShieldHtml.matchAll(
  /<div class="hcell [^"]*" data-house="(\d+)" style="grid-row:(\d+);grid-column:(\d+);">[\s\S]*?<span data-pattern="(\d{4})"><\/span>/g
)].map(match => ({house:Number(match[1]), row:Number(match[2]), col:Number(match[3]), pattern:match[4]}));
assert.equal(renderedCells.length, 16, "The interactive GEOBOARD renderer must emit all 16 numbered houses");
assert.deepEqual(renderedCells.map(cell=>cell.house), expectedOrderCode5,
  "The interactive renderer must show the same house-label order as the code-5 Excel capture");
assert.deepEqual(renderedCells.map(cell=>[cell.house,cell.row,cell.col,cell.pattern]),
  expectedOrderCode5.map(house=>[house,...result.caseCode5.view.layout[house],expectedCode5[house-1]]),
  "Rendered figure, house number, and grid coordinate must agree with the code-5 Excel capture");
assert.match(html, /const DEFAULT_SETTINGS\s*=\s*\{[^}]*shieldLayout:"latourou"/s,
  "Latourou must remain the default mode");

console.log("GEOBOARD regression: OK (Excel samples 3 and 5, rendered 16-house grid, dynamic view for codes 1–16; Latourou default retained)");
