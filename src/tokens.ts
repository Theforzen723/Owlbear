import { Image, Item, isImage } from "@owlbear-rodeo/sdk";
import { AgentData, readAgent } from "./shared";

export function isToken(item: Item): item is Image {
  return isImage(item) && (item.layer === "CHARACTER" || item.layer === "MOUNT");
}

export function getAgent(item: Item): AgentData | null {
  return readAgent(item.metadata as Record<string, unknown>);
}
