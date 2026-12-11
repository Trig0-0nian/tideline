import { AnimatePresence, motion } from "motion/react";
import { Footer, Header } from "./components/Chrome";
import { useRoute } from "./lib/route";
import Home from "./pages/Home";
import Method from "./pages/Method";
import Read from "./pages/Read";
import Result from "./pages/Result";

export default function App() {
  const route = useRoute();
  const immersive = route.name === "read" || route.name === "practice";

  return (
    <>
      {!immersive && <Header route={route.name} />}
      <AnimatePresence mode="wait" initial={false} onExitComplete={() => window.scrollTo(0, 0)}>
        <motion.div
          key={route.key}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.35, ease: [0.45, 0, 0.15, 1] }}
        >
          {route.name === "home" && <Home />}
          {route.name === "read" && <Read key="read" practice={false} query={route.query} />}
          {route.name === "practice" && <Read key="practice" practice query={route.query} />}
          {route.name === "result" && <Result id={route.param} />}
          {route.name === "method" && <Method section={route.param} />}
          {!immersive && <Footer />}
        </motion.div>
      </AnimatePresence>
    </>
  );
}
