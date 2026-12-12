import { describe, expect, it } from "vitest";
import { buildQuestions, rulesOnlyAnalysis } from "../src/lib/rules";
import type { BriefPoint } from "../src/lib/types";
import { mergeClientReply, parseReply } from "../src/lib/reply-merge";

// The reply the team tested with on the live site (labels, bold markup and a bullet).
const labelledReply = [
  "**Deliverables:** We need a complete, responsive bakery website where customers can explore our products, view images and place orders online.",
  "**Pages:** Home, About Us, Menu/Products, Product Details, Gallery, Online Ordering, Contact Us and Admin Dashboard.",
  "- Customers should be able to upload reference images when ordering customized cakes.",
  "**Deadline:** We would like the website completed within 5 weeks.",
  "**Budget:** Our maximum budget is ₹20,000, excluding domain registration and hosting charges.",
  "**Payments:** We haven't decided whether to offer online payments or cash on pickup.",
].join("\n");

const find = (points: ReturnType<typeof mergeClientReply>, category: string) => points.find((point) => point.category === category);

describe("reading a client's reply", () => {
  const initial = rulesOnlyAnalysis("Build a modern website quickly for my bakery. Need online ordering and a gallery. Budget 20k.").points;
  const updated = mergeClientReply(initial, labelledReply);

  it("strips labels and bold markup from quotes but keeps them verbatim", () => {
    expect(find(updated, "scope")?.quotedSpan).toBe("Home, About Us, Menu/Products, Product Details, Gallery, Online Ordering, Contact Us and Admin Dashboard.");
    expect(find(updated, "deadline")?.quotedSpan).toBe("We would like the website completed within 5 weeks.");
    // "would like" is a wish, not a vague comparison, so the deadline is confirmed.
    expect(find(updated, "deadline")?.label).toBe("Confirmed");
    for (const point of updated.filter((item) => item.source === "client reply")) {
      expect(labelledReply).toContain(point.quotedSpan);
      expect(point.quotedSpan).not.toContain("**");
    }
  });

  it("sends a labelled line only to its own item", () => {
    expect(find(updated, "deliverable")?.label).toBe("Confirmed");
    expect(find(updated, "budget")?.quotedSpan).toContain("₹20,000");
    expect(find(updated, "content")?.label).toBe("Missing");
    expect(find(updated, "domain")?.label).toBe("Missing");
    expect(find(updated, "acceptance")?.label).toBe("Missing");
    expect(find(updated, "style")?.label).toBe("Unclear");
  });

  it("keeps an undecided answer Unclear", () => {
    expect(find(updated, "integration")?.label).toBe("Unclear");
    expect(find(updated, "integration")?.rationale).toBe("The client hasn't decided this yet.");
  });

  it("maps numbered answers to the questions in the order they were sent", () => {
    const points = rulesOnlyAnalysis("Build a website.").points;
    const merged = mergeClientReply(points, "1. Six pages is fine\n2. We'll send all the photos", ["scope", "content"]);
    expect(find(merged, "scope")?.quotedSpan).toBe("Six pages is fine");
    expect(find(merged, "content")?.quotedSpan).toBe("We'll send all the photos");
  });

  it("splits lines into clauses with labels and numbers", () => {
    expect(parseReply("**Budget:** ₹30,000.\n3. By March")).toEqual([
      { quote: "₹30,000.", label: "budget", number: undefined },
      { quote: "By March", label: undefined, number: 3 },
    ]);
  });

  it("recognises a colour theme as the answer to the design question", () => {
    const points = rulesOnlyAnalysis("Build a website for my bakery. I like simple websites with warm colours.").points;
    const reply = "Hi,\nFor the first version, I want a simple and attractive homepage with our bakery name and featured products. The website should have a warm colour theme with cream, brown and pastel shades.\nThanks!";
    const style = find(mergeClientReply(points, reply), "style");
    expect(style?.label).toBe("Confirmed");
    expect(style?.quotedSpan).toBe("The website should have a warm colour theme with cream, brown and pastel shades.");
  });

  it("accepts a concrete design answer even when it also uses vague words", () => {
    const points = rulesOnlyAnalysis("Build a website for my bakery. I like simple websites.").points;
    const reply = "I prefer a simple, clean and modern design with warm colours like cream, light brown and pastel shades.";
    expect(find(mergeClientReply(points, reply), "style")?.label).toBe("Confirmed");
  });

  it("still sends a purely vague answer back", () => {
    const points = rulesOnlyAnalysis("Build a website for my bakery. I like simple websites.").points;
    expect(find(mergeClientReply(points, "Design: just make it modern."), "style")?.label).toBe("Unclear");
  });
});

describe("replies in parts, numbered from the first message", () => {
  const request = "Build a modern website quickly for my bakery. Need online ordering and a gallery. Budget 20k.";
  const reply1 = "1. Indian rupees, 20,000 for design and build. Hosting not included.\n2. A working website I can update myself\n3. Home, Menu, Order, Gallery and Contact\n4. Not sure yet, we haven't decided";
  const reply2 = "4. We want it live by 20 January\n5. I will send the photos and menu text\n6. UPI and card payments\n7. We already own the domain, please handle the hosting";
  const orderOf = (points: BriefPoint[]) => buildQuestions(points).map((question) => points.find((point) => point.id === question.pointId)!.category);
  const valueOf = (points: BriefPoint[], category: string) => points.filter((point) => point.category === category).map((point) => `${point.label}: ${point.quotedSpan}`).join(" | ");

  function check(points: BriefPoint[]) {
    expect(valueOf(points, "deadline")).toBe("Confirmed: We want it live by 20 January");
    expect(valueOf(points, "content")).toBe("Confirmed: I will send the photos and menu text");
    expect(valueOf(points, "integration")).toBe("Confirmed: UPI and card payments");
    expect(valueOf(points, "domain")).toMatch(/^Confirmed: We already own the domain/);
    expect(valueOf(points, "style")).not.toMatch(/UPI/);
    expect(valueOf(points, "acceptance")).not.toMatch(/photos/);
  }

  it("reads both replies against the list that was sent", () => {
    const start = rulesOnlyAnalysis(request).points;
    // The exact order of the WhatsApp message the client answered.
    const sent = ["budget", "deliverable", "scope", "deadline", "content", "integration", "domain"] as BriefPoint["category"][];
    const afterFirst = mergeClientReply(start, reply1, sent);
    expect(valueOf(afterFirst, "deadline")).toMatch(/^Unclear: Not sure yet/);
    check(mergeClientReply(afterFirst, reply2, sent));
  });

  it("still puts each answer in the right place if only the renumbered list is known", () => {
    const start = rulesOnlyAnalysis(request).points;
    const sent = ["budget", "deliverable", "scope", "deadline", "content", "integration", "domain"] as BriefPoint["category"][];
    const afterFirst = mergeClientReply(start, reply1, sent);
    expect(valueOf(afterFirst, "budget")).toMatch(/^Confirmed: Indian rupees/);
    check(mergeClientReply(afterFirst, reply2, orderOf(afterFirst)));
  });
});

describe("answers that continue as a list", () => {
  const request = "Build a modern website quickly for my bakery. Need online ordering and a gallery. Budget 20k.";
  const start = rulesOnlyAnalysis(request).points;
  const order = ["budget", "deliverable", "scope", "deadline", "content", "integration", "domain"] as BriefPoint["category"][];

  it("keeps every item of a list under a numbered answer", () => {
    const reply = "3. എനിക്ക് താഴെ പറയുന്ന പേജുകൾ വേണം:\n- ഹോം\n- മെനു\n- ഓർഡർ\n- കോൺടാക്റ്റ്\n4. ജനുവരി 20-നുള്ളിൽ";
    const updated = mergeClientReply(start, reply, order);
    const scope = updated.find((point) => point.category === "scope")!;
    expect(scope).toMatchObject({ label: "Confirmed", editedValue: "ഹോം, മെനു, ഓർഡർ, കോൺടാക്റ്റ്" });
    expect(reply).toContain(scope.quotedSpan);
    expect(scope.quotedSpan).toMatch(/^എനിക്ക് താഴെ[\s\S]*കോൺടാക്റ്റ്$/);
    expect(updated.find((point) => point.category === "deadline")?.quotedSpan).toBe("ജനുവരി 20-നുള്ളിൽ");
  });

  it("allows a blank line before the list, and a labelled answer too", () => {
    const reply = "Pages:\n\n- Home\n- Menu\n- Contact\nDeadline: 20 January";
    const updated = mergeClientReply(start, reply, []);
    expect(updated.find((point) => point.category === "scope")?.editedValue).toBe("Home, Menu, Contact");
    expect(updated.find((point) => point.category === "deadline")?.quotedSpan).toBe("20 January");
  });
});

describe("a yoga studio's numbered reply", () => {
  it("keeps 'A finished website … and pay' as the deliverable, and the whole of a two-sentence answer", () => {
    const points = rulesOnlyAnalysis("Hi, I run a yoga studio. I want a website where people can see the class timetable and book a class. Online payment would be nice.").points;
    const order = ["deliverable", "integration"] as BriefPoint["category"][];
    const reply = "1. A finished website where people can see the timetable, book a class and pay.\n2. Yes, online payment is a must, through Razorpay with UPI. Card payments too.";
    const updated = mergeClientReply(points, reply, order);
    expect(updated.find((point) => point.category === "deliverable")?.quotedSpan).toMatch(/^A finished website/);
    expect(updated.find((point) => point.category === "integration")?.quotedSpan).toBe("Yes, online payment is a must, through Razorpay with UPI. Card payments too.");
  });
});

describe("plain replies in Indian languages, without numbers", () => {
  const cases: [string, string, string][] = [
    ["Malayalam",
      "നമസ്കാരം, എന്റെ ട്യൂഷൻ സെന്ററിന് ഒരു ആപ്പ് വേണം. കുട്ടികൾക്ക് ക്ലാസ് നോട്ടുകൾ കാണാനും ഫീസ് ഓൺലൈനായി അടയ്ക്കാനും പറ്റണം. ഡിസൈൻ മോഡേൺ ആയിരിക്കണം. അടുത്ത മാസം തന്നെ വേണം. ബജറ്റ് 40000 രൂപ.",
      "ആൻഡ്രോയിഡ് ആപ്പ് മാത്രം മതി. ജനുവരി 31-നു മുമ്പ് വേണം. നീലയും വെള്ളയും നിറങ്ങൾ, ലളിതമായ ഡിസൈൻ മതി. ആപ്പ് മലയാളത്തിലും ഇംഗ്ലീഷിലും വേണം."],
    ["Hindi",
      "नमस्ते, मुझे अपनी बेकरी के लिए एक वेबसाइट चाहिए। डिज़ाइन मॉडर्न होना चाहिए। जल्दी चाहिए।",
      "15 जनवरी तक चाहिए। फोटो और टेक्स्ट हम भेज देंगे। वेबसाइट हिंदी और अंग्रेज़ी दोनों में हो।"],
    ["Tamil",
      "வணக்கம், என் பேக்கரிக்கு ஒரு இணையதளம் வேண்டும். டிசைன் அழகாக இருக்க வேண்டும். சீக்கிரம் வேண்டும்.",
      "ஜனவரி 20-க்குள் வேண்டும். படங்களை நாங்கள் தருவோம். இணையதளம் தமிழ் மற்றும் ஆங்கிலம் இரண்டிலும் வேண்டும்."],
  ];
  for (const [language, request, reply] of cases) {
    it(`fills the deadline, and more, from a ${language} reply`, () => {
      const points = rulesOnlyAnalysis(request).points;
      const updated = mergeClientReply(points, reply);
      const changed = updated.filter((point, index) => point.label !== points[index].label);
      expect(updated.find((point) => point.category === "deadline")?.source).toBe("client reply");
      expect(changed.length).toBeGreaterThanOrEqual(2);
      if (language === "Malayalam") expect(changed.map((point) => point.category).sort()).toEqual(["deadline", "language", "platform", "style"]);
      for (const point of changed) expect(reply).toContain(point.quotedSpan);
    });
  }
});
