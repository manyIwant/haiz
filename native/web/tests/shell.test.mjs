import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (p) => readFileSync(new URL(p, import.meta.url), "utf8");

test("Refraction has a distinct launcher name", () => {
  const strings = read("../../android/app/src/main/res/values/strings.xml");
  assert.match(strings, /<string name="app_name">HAIZ 折光<\/string>/);
  assert.match(strings, /<string name="title_activity_main">HAIZ 折光<\/string>/);
  assert.equal(JSON.parse(read("../../capacitor.config.json")).appName, "HAIZ 折光");
});

test("Refraction installs separately from HAIZ and Afterword", () => {
  assert.match(read("../../android/app/build.gradle"), /applicationId\s+"space\.haiz\.app\.refraction"/);
  assert.equal(JSON.parse(read("../../capacitor.config.json")).appId, "space.haiz.app.refraction");
});
