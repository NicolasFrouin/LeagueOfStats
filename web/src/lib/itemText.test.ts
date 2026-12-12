import { describe, expect, test } from "bun:test";
import { parseItemText } from "./itemText.ts";

describe("parseItemText", () => {
  test("stats as a block, then the passive with its name and keywords", () => {
    const text = parseItemText(
      "<mainText><stats><attention>45</attention> Attack Damage<br><attention>40%</attention> Attack Speed</stats><br><br><passive>Bring It Down</passive><br>Every third Attack deals <physicalDamage>bonus physical damage</physicalDamage> <OnHit>On-Hit</OnHit>.</mainText>",
    );
    expect(text).toEqual([
      { style: "block", children: [{ style: "value", children: ["45"] }, " Attack Damage", { br: true }, { style: "value", children: ["40%"] }, " Attack Speed"] },
      { style: "name", children: ["Bring It Down"] },
      { br: true },
      "Every third Attack deals ",
      { style: "keyword", children: ["bonus physical damage"] },
      " ",
      { style: "keyword", children: ["On-Hit"] },
      ".",
    ]);
  });

  test("drops empty stats and trailing breaks, keeps unknown tags' text and decodes entities", () => {
    const text = parseItemText("<mainText><stats></stats><br><br>Rewards &amp; more<br><font color = '#00FF00'>Gold</font><br><br><br>• Boots</mainText><br>");
    expect(text).toEqual(["Rewards & more", { br: true }, "Gold", { br: true }, { br: true }, "• Boots"]);
  });

  test("puts an active or passive on its own line", () => {
    expect(parseItemText("Upgrades for free.<active>Active</active> (4 charges)")).toEqual(["Upgrades for free.", { br: true }, { style: "name", children: ["Active"] }, " (4 charges)"]);
  });

  test("tolerates unclosed and stray tags, and never turns markup into elements", () => {
    expect(parseItemText("<li><passive>Slay:</passive> gain <b>Omnivamp")).toEqual([{ style: "name", children: ["Slay:"] }, " gain ", { style: "value", children: ["Omnivamp"] }]);
    expect(parseItemText("a </stats> b")).toEqual(["a ", " b"]);
    expect(parseItemText('<script>alert("x")</script><img src=x onerror=alert(1)> 1 < 2')).toEqual(['alert("x")', " 1 ", "<", " 2"]);
  });
});
