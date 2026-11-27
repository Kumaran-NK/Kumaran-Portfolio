import Navbar from "./components/Navbar";
import Hero from "./components/Hero";
import About from "./components/About";
import Projects from "./components/Projects";
import Experience from "./components/Experience";
import SkillsInnovation from "./components/Skillsinnovation";
import Contact from "./components/Contact";
import Certifications from "./components/Certifications";
import NanoTransition from "./components/NanoTransition";

export default function App() {
  return (
    <NanoTransition>
      <div className="min-h-screen">
        <Navbar />
        <main>
          <Hero />
          <About />
          <Projects />
          <Experience />
          <Certifications />
          <SkillsInnovation />
          <Contact />
        </main>
      </div>
    </NanoTransition>
  );
}
