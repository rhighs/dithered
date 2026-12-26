import { describe, expect, test } from "vitest";
import { normalizeMediaAsset } from "../../src/core/studio-model.ts";
import { sizeSvg } from "../../src/core/svg.ts";

const NS = 'xmlns="http://www.w3.org/2000/svg"';

function rootAttributes(svg: string): Record<string, string> {
  const tag = /<(?:\w+:)?svg\b[^>]*>/.exec(svg)?.[0] ?? "";
  return Object.fromEntries(
    Array.from(tag.matchAll(/\s([\w:-]+)=["']([^"']*)["']/g), ([, name = "", value = ""]) => [
      name,
      value,
    ]),
  );
}

describe("sizeSvg", () => {
  test.each([
    ["viewBox only", 'viewBox="0 0 200 50"', "1024", "256", "0 0 200 50"],
    ["viewBox with commas", 'viewBox="-10,-10, 50,200"', "256", "1024", "-10,-10, 50,200"],
    ["large viewBox", 'viewBox="0 0 100000 50000"', "1024", "512", "0 0 100000 50000"],
    [
      "percentage size",
      'width="100%" height="100%" viewBox="0 0 50 200"',
      "256",
      "1024",
      "0 0 50 200",
    ],
    ["em size", 'width="1em" height="1em" viewBox="0 0 512 256"', "1024", "512", "0 0 512 256"],
    ["ex size", 'width="2ex" height="2ex" viewBox="0 0 512 256"', "1024", "512", "0 0 512 256"],
    ["missing height", 'width="40" viewBox="0 0 200 50"', "1024", "256", "0 0 200 50"],
    ["missing width", 'height="40" viewBox="0 0 200 50"', "1024", "256", "0 0 200 50"],
    ["zero size", 'width="0" height="0" viewBox="0 0 200 50"', "1024", "256", "0 0 200 50"],
    ["small size", 'width="24" height="24" viewBox="0 0 24 24"', "1024", "1024", "0 0 24 24"],
    ["small size without viewBox", 'width="24" height="12"', "1024", "512", "0 0 24 12"],
    ["pixel units", 'width="24px" height=" 12PX "', "1024", "512", "0 0 24 12"],
    ["inches", 'width="1in" height="0.5in"', "1024", "512", "0 0 96 48"],
    ["points and picas", 'width="72pt" height="3pc"', "1024", "512", "0 0 96 48"],
    [
      "centimetres and millimetres",
      'width="2.54cm" height="12.7mm" viewBox="0 0 8 4"',
      "1024",
      "512",
      "0 0 8 4",
    ],
    ["exponent", 'width="1e1" height="5"', "1024", "512", "0 0 10 5"],
    ["no size at all", "", "1024", "512", "0 0 300 150"],
    ["invalid viewBox", 'viewBox="0 0 0 0"', "1024", "512", "0 0 300 150"],
    ["very thin shape", 'viewBox="0 0 5000 1"', "1024", "1", "0 0 5000 1"],
    ["thin and long", 'width="3000" height="0.5"', "3000", "1", "0 0 3000 0.5"],
  ])("sizes an SVG with %s", (_name, attributes, width, height, viewBox) => {
    const sized = sizeSvg(`<svg ${NS} ${attributes}><path d="M0 0"/></svg>`);
    expect(rootAttributes(sized)).toEqual({
      xmlns: "http://www.w3.org/2000/svg",
      width,
      height,
      viewBox,
    });
    expect(sized.endsWith('><path d="M0 0"/></svg>')).toBe(true);
    expect(sizeSvg(sized)).toBe(sized);
  });

  test.each([
    ["a large size", `<svg ${NS} width="1024" height="300"><g/></svg>`],
    ["a large size in inches", `<svg ${NS} width="11in" height="8in"><g/></svg>`],
    ["another root element", '<html><svg width="24" height="24"></svg></html>'],
    ["a root that only starts with svg", '<svgs width="24" height="24"/>'],
    ["an svg inside a comment", '<!-- <svg width="24" height="24"> -->'],
    ["an unfinished root tag", '<svg width="24" height="24'],
    ["plain text", "width=24"],
    ["nothing", ""],
  ])("returns the source unchanged for %s", (_name, source) => {
    expect(sizeSvg(source)).toBe(source);
  });

  test("finds the root after a prolog, comments, and a doctype with entities", () => {
    const prolog = `\u{feff}<?xml version="1.0" encoding="UTF-8"?>
<!-- <svg width="9000" height="9000"> it's "fine" -->
<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/svg11.dtd" [
  <!ENTITY ns "http://www.w3.org/2000/svg">
]>
`;
    const sized = sizeSvg(`${prolog}<svg:svg xmlns:svg="&ns;" viewBox="0 0 4 2"/>`);
    expect(sized).toBe(
      `${prolog}<svg:svg width="1024" height="512" xmlns:svg="&ns;" viewBox="0 0 4 2"/>`,
    );
  });

  test("changes only the size of the root element", () => {
    const sized = sizeSvg(
      `<svg ${NS} stroke-width='3' data-note=' width="7" > ' line-height="2" width='24' height='24'><rect width="4" height="4"/></svg>`,
    );
    expect(sized).toBe(
      `<svg width="1024" height="1024" viewBox="0 0 24 24" ${NS} stroke-width='3' data-note=' width="7" > ' line-height="2"><rect width="4" height="4"/></svg>`,
    );
  });
});

describe("SVG media assets", () => {
  const encode = (text: string): string => Buffer.from(text).toString("base64");
  const decode = (data: string): string => Buffer.from(data, "base64").toString();

  test("carry an explicit size and keep their other bytes", () => {
    const asset = normalizeMediaAsset({
      data: encode(`\u{feff}<svg ${NS} viewBox="0 0 200 50"><text>Zoë 日本</text></svg>`),
      mime: "image/svg+xml",
      name: "mark.svg",
    });
    expect(decode(asset.data)).toBe(
      `\u{feff}<svg width="1024" height="256" ${NS} viewBox="0 0 200 50"><text>Zoë 日本</text></svg>`,
    );
    expect(asset.dataUrl).toBe(`data:image/svg+xml;base64,${asset.data}`);
    expect(normalizeMediaAsset({ dataUrl: asset.dataUrl, name: "mark.svg" })).toEqual(asset);
  });

  test("keep payloads that are not SVG text or not SVG images", () => {
    const source = encode(`<svg ${NS} viewBox="0 0 200 50"/>`);
    expect(normalizeMediaAsset({ data: source, mime: "image/png", name: "a.png" }).data).toBe(
      source,
    );
    expect(normalizeMediaAsset({ data: "A", mime: "image/svg+xml", name: "a.svg" }).data).toBe("A");
  });
});
