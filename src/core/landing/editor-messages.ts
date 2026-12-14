import { applySectionOperation } from "./operations.ts";
import { patchLanding } from "./patch.ts";
import { getEditableRoot } from "./roots.ts";
import {
  COMPONENT_REGION,
  type EditorMessage,
  type ElementChange,
  type ElementInfo,
  type Landing,
  TEXT_FIELDS,
} from "./schema.ts";
import { isComponent, isRootId, regionFor, SECTION_ID } from "./validators.ts";

function isElementChange(value: unknown): value is ElementChange {
  if (!value || typeof value !== "object") {
    return false;
  }

  const change = value as Record<string, unknown>;

  if (change["kind"] === "remove") {
    return true;
  }

  if (change["kind"] === "text") {
    return typeof change["value"] === "string" && change["value"].length <= 16_000_000;
  }

  if (change["kind"] === "html") {
    return typeof change["html"] === "string" && change["html"].length <= 16_000_000;
  }

  if (change["kind"] === "insert") {
    return (
      typeof change["html"] === "string" &&
      change["html"].length <= 16_000_000 &&
      ["before", "after", "start", "end"].includes(String(change["where"]))
    );
  }

  if (change["kind"] === "attributes" || change["kind"] === "style") {
    return (
      Boolean(change["values"]) &&
      typeof change["values"] === "object" &&
      !Array.isArray(change["values"]) &&
      Object.values(change["values"] as Record<string, unknown>).every(
        (entry) => entry === null || typeof entry === "string",
      )
    );
  }

  return false;
}

function isElementInfo(value: unknown): value is ElementInfo {
  if (!value || typeof value !== "object") {
    return false;
  }

  const info = value as Record<string, unknown>;
  const hasStrings = ["node", "tag", "text", "html"].every((key) => typeof info[key] === "string");
  const hasRecords = [info["attributes"], info["style"]].every(
    (record) =>
      Boolean(record) &&
      typeof record === "object" &&
      !Array.isArray(record) &&
      Object.values(record as Record<string, unknown>).every((entry) => typeof entry === "string"),
  );
  const hasAncestors =
    Array.isArray(info["ancestors"]) &&
    info["ancestors"].every(
      (entry) =>
        Boolean(entry) &&
        typeof entry === "object" &&
        ["node", "tag", "label"].every(
          (key) => typeof (entry as Record<string, unknown>)[key] === "string",
        ),
    );

  return hasStrings && hasRecords && hasAncestors;
}

export function isEditorMessage(value: unknown): value is EditorMessage {
  if (!value || typeof value !== "object") {
    return false;
  }

  const message = value as Record<string, unknown>;

  if (message["dither"] === "section-select") {
    return message["id"] === null || isRootId(message["id"]);
  }

  if (message["dither"] === "section-html") {
    return (
      isRootId(message["id"]) &&
      typeof message["revision"] === "string" &&
      typeof message["html"] === "string" &&
      message["html"].length <= 16_000_000 &&
      (message["selectedNode"] === null || typeof message["selectedNode"] === "string")
    );
  }

  if (message["dither"] === "element-action" || message["dither"] === "element-select") {
    if (
      !isRootId(message["id"]) ||
      typeof message["node"] !== "string" ||
      typeof message["revision"] !== "string"
    ) {
      return false;
    }

    return message["dither"] === "element-action"
      ? isElementChange(message["change"])
      : isElementInfo(message["info"]) && message["info"].node === message["node"];
  }

  if (message["dither"] === "section-text") {
    return (
      typeof message["id"] === "string" &&
      SECTION_ID.test(message["id"]) &&
      (message["key"] === "headline" || message["key"] === "body") &&
      typeof message["value"] === "string" &&
      (message["item"] === undefined ||
        (typeof message["item"] === "number" &&
          Number.isInteger(message["item"]) &&
          message["item"] >= 0))
    );
  }

  if (message["dither"] === "move") {
    if (!isComponent(message["id"]) || !message["place"] || typeof message["place"] !== "object") {
      return false;
    }

    const place = message["place"] as Record<string, unknown>;
    return (
      ["x", "y", "ax", "ay"].every(
        (key) => typeof place[key] === "number" && Number.isFinite(place[key]),
      ) &&
      (place["w"] === undefined || (typeof place["w"] === "number" && Number.isFinite(place["w"])))
    );
  }

  if (message["dither"] === "text") {
    return (
      typeof message["key"] === "string" &&
      typeof message["value"] === "string" &&
      ((TEXT_FIELDS as readonly string[]).includes(message["key"]) ||
        message["key"] === "corner1" ||
        message["key"] === "corner2" ||
        /^(cta|nav):[0-9]+$/.test(message["key"]))
    );
  }

  if (message["dither"] === "remove") {
    return (
      isComponent(message["id"]) ||
      (typeof message["id"] === "string" &&
        (/^(cta|nav|social):[0-9]+$/.test(message["id"]) ||
          (message["id"].startsWith("section:") && isRootId(message["id"].slice(8)))))
    );
  }

  return false;
}

export function applyEdit(landing: Landing, message: EditorMessage): Landing {
  if (!isEditorMessage(message)) {
    return landing;
  }

  if (message.dither === "section-select" || message.dither === "element-select") {
    return landing;
  }

  if (message.dither === "section-html" || message.dither === "element-action") {
    const region = regionFor(message.id);
    if (!region && !landing.sections.some((section) => section.id === message.id)) {
      return landing;
    }

    const root = getEditableRoot(landing, message.id);
    if (message.revision !== root.revision) {
      return landing;
    }

    return message.dither === "section-html"
      ? applySectionOperation(landing, { op: "compose", id: message.id, html: message.html })
      : applySectionOperation(landing, {
          op: "element",
          id: message.id,
          node: message.node,
          change: message.change,
        });
  }

  if (message.dither === "section-text") {
    const section = landing.sections.find((entry) => entry.id === message.id);
    if (!section || section.composition !== undefined) {
      return landing;
    }

    if (message.item === undefined) {
      return applySectionOperation(landing, {
        op: "edit",
        id: message.id,
        patch: { [message.key]: message.value },
      });
    }

    if (!section.items[message.item]) {
      return landing;
    }

    return applySectionOperation(landing, {
      op: "edit",
      id: message.id,
      patch: {
        items: section.items.map((item, index) =>
          index === message.item ? { ...item, [message.key]: message.value } : item,
        ),
      },
    });
  }

  if (message.dither === "move") {
    return patchLanding(landing, { place: { ...landing.place, [message.id]: message.place } });
  }

  if (message.dither === "text") {
    const head = message.key.split(":")[0] ?? "";
    const region = COMPONENT_REGION[head];
    if (region && landing.regions?.[region] !== undefined) {
      return landing;
    }

    const value = String(message.value);
    if ((TEXT_FIELDS as readonly string[]).includes(message.key)) {
      const key = message.key as (typeof TEXT_FIELDS)[number];
      return patchLanding(landing, {
        [key]: value,
        ...(key === "brand" && landing.title === landing.brand ? { title: value } : {}),
      });
    }

    if (message.key === "corner1") {
      return patchLanding(landing, { corners: [value, landing.corners[1]] });
    }

    if (message.key === "corner2") {
      return patchLanding(landing, { corners: [landing.corners[0], value] });
    }

    const [list, position] = message.key.split(":");
    const index = Number(position);
    if (list === "cta" && landing.ctas[index]) {
      return patchLanding(landing, {
        ctas: landing.ctas.map((cta, current) =>
          current === index ? { ...cta, label: value } : cta,
        ),
      });
    }

    if (list === "nav" && landing.nav[index]) {
      return patchLanding(landing, {
        nav: landing.nav.map((item, current) =>
          current === index ? { ...item, label: value } : item,
        ),
      });
    }

    return landing;
  }

  if (message.dither === "remove") {
    if (message.id.startsWith("section:")) {
      const id = message.id.slice(8);
      if (regionFor(id)) {
        return applySectionOperation(landing, {
          op: "element",
          id,
          node: "root",
          change: { kind: "remove" },
        });
      }

      return landing.sections.some((section) => section.id === id)
        ? applySectionOperation(landing, { op: "remove", id })
        : landing;
    }

    const [list, position] = message.id.split(":");
    const region = COMPONENT_REGION[list ?? ""];
    if (region && landing.regions?.[region] !== undefined) {
      return landing;
    }

    const index = Number(position);
    if (list === "cta") {
      return patchLanding(landing, {
        ctas: landing.ctas.filter((_, current) => current !== index),
      });
    }

    if (list === "nav") {
      return patchLanding(landing, { nav: landing.nav.filter((_, current) => current !== index) });
    }

    if (list === "social") {
      return patchLanding(landing, {
        socials: landing.socials.filter((_, current) => current !== index),
      });
    }

    return isComponent(message.id)
      ? patchLanding(landing, { hidden: [...landing.hidden, message.id] })
      : landing;
  }

  return landing;
}
