import { BrowserRouter as Router, Route, Routes } from "react-router-dom";
import ReportsPage from "./pages/ReportsPage.jsx";
import LivePage from "./pages/LivePage.jsx";
import LiveRunPage from "./pages/LiveRunPage.jsx";
import { ThemeProvider } from "./lib/theme.jsx";
import { LiveProvider } from "./lib/liveRuns.jsx";

function App() {
  return (
    <ThemeProvider>
      <LiveProvider>
        <Router>
          <Routes>
            <Route path="/" element={<ReportsPage />} />
            <Route path="/live" element={<LivePage />} />
            <Route path="/live/:id" element={<LiveRunPage />} />
          </Routes>
        </Router>
      </LiveProvider>
    </ThemeProvider>
  );
}

export default App;
