import React from "react";
import { type Agent, type Property } from "../data";
import FullScreenChatWorkspace, { buildAccurateAgentReply } from "./FullScreenChatWorkspace";

export { buildAccurateAgentReply };

export default function DirectAgentChatModal({ agent, onClose, onSelectProperty }: { agent: Agent; onClose: () => void; onSelectProperty?: (p: Property) => void }) {
  return <FullScreenChatWorkspace initialAgent={agent} onClose={onClose} onSelectProperty={onSelectProperty} />;
}
