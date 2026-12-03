import assert from "assert";
import { buildMoodleCodeRunnerXml } from "./moodleXmlBuilder.js";

function testMoodleXml() {
  console.log("🧪 Testing Moodle CodeRunner XML Builder...");

  const sampleQuestions = [
    {
      id: "q1",
      title: "Two Sum Problem",
      description: "<p>Find two numbers that sum up to target.</p>",
      category: "DSA",
      subtopic: "Arrays",
      difficulty: "Easy",
      solutionCode: 'import sys\nprint("solution")',
      testCases: [
        { input: "4\n2 7 11 15\n9\n", expectedOutput: "0 1\n" },
        { input: "3\n3 2 4\n6\n", expectedOutput: "1 2\n" },
      ],
    },
    {
      id: "q2",
      title: "Breadth First Search on Grid",
      description: "<p>Find shortest path from top-left to bottom-right.</p>",
      category: "DSA",
      subtopic: "Graphs",
      difficulty: "Medium",
      solutionCode: "def bfs(): pass",
      testCases: [{ input: "1\n", expectedOutput: "1\n" }],
    },
  ];

  const xml = buildMoodleCodeRunnerXml(sampleQuestions);

  assert(
    xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'),
    "Must start with XML declaration",
  );
  assert(xml.includes("<quiz>"), "Must contain <quiz> root tag");
  assert(xml.includes("</quiz>"), "Must close </quiz> root tag");
  assert(
    xml.includes("$course$/top/DSA/Arrays"),
    "Must include hierarchical category taxonomy for Arrays",
  );
  assert(
    xml.includes("$course$/top/DSA/Graphs"),
    "Must include hierarchical category taxonomy for Graphs",
  );
  assert(
    xml.includes('<question type="coderunner">'),
    "Must contain coderunner question type",
  );
  assert(
    xml.includes("<text>Two Sum Problem</text>"),
    "Must serialize the title as XML text",
  );
  assert(
    xml.includes("<coderunnertype>python3</coderunnertype>"),
    "Must declare python3 coderunner type",
  );
  assert(
    xml.includes('useasexample="1"'),
    "First sample test case should be marked as example",
  );

  const escaped = buildMoodleCodeRunnerXml([{
    id: "boundary", title: "A & B ]]> C", description: "<p>Expected formatting</p>",
    category: "A -- B", subtopic: "A & B",
    testCases: [{ input: "line ]]> &", expectedOutput: "1 < 2" }],
  }]);
  assert(escaped.includes("<text>A &amp; B ]]&gt; C</text>"));
  assert(escaped.includes("<text>line ]]&gt; &amp;</text>"));
  assert(escaped.includes("<text>1 &lt; 2</text>"));
  assert(escaped.includes("<text>&lt;p&gt;Expected formatting&lt;/p&gt;</text>"));
  assert(!escaped.includes("<!-- Category:"));

  console.log("Moodle CodeRunner XML tests passed");
}

testMoodleXml();
