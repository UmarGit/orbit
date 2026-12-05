import { AnimatePresence, MotionConfig } from "motion/react";
import { DevHud } from "../metrics/DevHud";
import { useTools } from "../store/tools";
import { ChatField } from "./ChatField";
import { Home } from "./home/Home";
import { ToolView } from "./tool/ToolView";

export function App() {
  const phase = useTools((state) => state.phase);
  const activeId = useTools((state) => state.activeId);
  const showTool = phase !== "home" && activeId !== null;

  return (
    <MotionConfig reducedMotion="user">
      <AnimatePresence mode="wait" initial={false}>
        {showTool ? <ToolView key={activeId} toolId={activeId} /> : <Home key="home" />}
      </AnimatePresence>
      <ChatField />
      <DevHud />
    </MotionConfig>
  );
}
