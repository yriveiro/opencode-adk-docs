import { describe, expect, it } from "bun:test";
import { fileToModule, indexPythonFile } from "../src/testing";

describe("Python Indexer", () => {
  describe("fileToModule", () => {
    it("should convert file paths to module paths", () => {
      expect(fileToModule("src/google/adk/agents/llm_agent.py")).toBe(
        "google.adk.agents.llm_agent",
      );
      expect(fileToModule("src/google/adk/__init__.py")).toBe("google.adk");
      expect(fileToModule("src/google/adk/tools/base_tool.py")).toBe("google.adk.tools.base_tool");
    });

    it("should handle files without src/ prefix", () => {
      expect(fileToModule("google/adk/agent.py")).toBe("google.adk.agent");
    });
  });

  describe("indexPythonFile", () => {
    it("should extract class definitions", () => {
      const content = [
        "class LlmAgent(BaseAgent):",
        '    """An agent powered by a language model."""',
        "",
        "    def __init__(self, model, name):",
        '        """Initialize the agent."""',
        "        self.model = model",
      ].join("\n");

      const entries = indexPythonFile(content, "src/google/adk/agents/llm_agent.py", "adk-python");

      const classes = entries.filter((e) => e.kind === "class");
      expect(classes.length).toBe(1);
      expect(classes[0].name).toBe("LlmAgent");
      expect(classes[0].signature).toBe("(BaseAgent)");
      expect(classes[0].snippet).toBe("An agent powered by a language model.");
      expect(classes[0].module).toBe("google.adk.agents.llm_agent");
    });

    it("should extract function definitions", () => {
      const content = [
        "def create_agent(name: str, model: str = 'gemini') -> Agent:",
        '    """Create a new agent with the given configuration."""',
        "    return Agent(name=name, model=model)",
      ].join("\n");

      const entries = indexPythonFile(content, "src/google/adk/factory.py", "adk-python");

      const funcs = entries.filter((e) => e.kind === "function");
      expect(funcs.length).toBe(1);
      expect(funcs[0].name).toBe("create_agent");
      expect(funcs[0].snippet).toBe("Create a new agent with the given configuration.");
      expect(funcs[0].signature).toContain("name: str");
    });

    it("should extract methods within classes", () => {
      const content = [
        "class MyAgent(BaseAgent):",
        '    """My custom agent."""',
        "",
        "    def run(self, input_text: str) -> str:",
        '        """Run the agent on input text."""',
        "        return self.process(input_text)",
        "",
        "    def process(self, text: str) -> str:",
        '        """Process the text."""',
        "        return text.upper()",
      ].join("\n");

      const entries = indexPythonFile(content, "src/google/adk/my_agent.py", "adk-python");

      const methods = entries.filter((e) => e.kind === "method");
      expect(methods.length).toBe(2);
      expect(methods[0].name).toBe("MyAgent.run");
      expect(methods[1].name).toBe("MyAgent.process");
    });

    it("should skip boring dunder methods", () => {
      const content = [
        "class Foo:",
        "    def __init__(self):",
        "        pass",
        "    def __repr__(self):",
        "        pass",
        "    def __str__(self):",
        "        pass",
        "    def important_method(self):",
        "        pass",
      ].join("\n");

      const entries = indexPythonFile(content, "src/foo.py", "adk-python");

      const methods = entries.filter((e) => e.kind === "method");
      // Should have __init__ and important_method, skip __repr__ and __str__
      expect(methods.some((m) => m.name === "Foo.__init__")).toBe(true);
      expect(methods.some((m) => m.name === "Foo.important_method")).toBe(true);
      expect(methods.some((m) => m.name === "Foo.__repr__")).toBe(false);
      expect(methods.some((m) => m.name === "Foo.__str__")).toBe(false);
    });

    it("should skip private top-level functions but keep private methods", () => {
      const content = [
        "def _helper():",
        "    pass",
        "",
        "def public_func():",
        "    pass",
        "",
        "class Foo:",
        "    def _internal(self):",
        "        pass",
      ].join("\n");

      const entries = indexPythonFile(content, "src/utils.py", "adk-python");

      expect(entries.some((e) => e.name === "_helper")).toBe(false);
      expect(entries.some((e) => e.name === "public_func")).toBe(true);
      expect(entries.some((e) => e.name === "Foo._internal")).toBe(true);
    });

    it("should detect decorators", () => {
      const content = ["@override", "def my_method(self):", "    pass"].join("\n");

      // This is a top-level decorated function
      const entries = indexPythonFile(content, "src/test.py", "adk-python");

      const funcs = entries.filter((e) => e.kind === "function");
      expect(funcs.length).toBe(1);
      expect(funcs[0].snippet).toContain("@override");
    });

    it("should handle async functions", () => {
      const content = [
        "async def fetch_data(url: str) -> dict:",
        '    """Fetch data from URL."""',
        "    pass",
      ].join("\n");

      const entries = indexPythonFile(content, "src/fetcher.py", "adk-python");

      expect(entries.length).toBe(1);
      expect(entries[0].name).toBe("fetch_data");
      expect(entries[0].kind).toBe("function");
    });

    it("should handle empty files", () => {
      const entries = indexPythonFile("", "src/empty.py", "adk-python");
      expect(entries).toEqual([]);
    });

    it("should handle multi-line signatures", () => {
      const content = [
        "def complex_func(",
        "    arg1: str,",
        "    arg2: int,",
        "    arg3: bool = True,",
        ") -> str:",
        '    """A complex function."""',
        "    pass",
      ].join("\n");

      const entries = indexPythonFile(content, "src/complex.py", "adk-python");

      expect(entries.length).toBe(1);
      expect(entries[0].signature).toContain("arg1: str");
      expect(entries[0].signature).toContain("arg2: int");
    });
  });
});
