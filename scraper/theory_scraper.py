import requests
from bs4 import BeautifulSoup
from urllib.parse import urljoin, urlparse
from datetime import date
from typing import List, Dict
from pathlib import Path
import argparse

# The registry deliberately contains seed pages only. Related-page discovery is
# bounded to two same-host pages per seed and never follows arbitrary links.
THEORY_SOURCES = [
    ("JavaTPoint", "DBMS", "interview", "https://www.tpointtech.com/dbms-interview-questions"),
    ("JavaTPoint", "SQL", "interview", "https://www.tpointtech.com/sql-interview-questions"),
    ("JavaTPoint", "Oracle", "interview", "https://www.tpointtech.com/oracle-interview-questions"),
    ("JavaTPoint", "MongoDB", "interview", "https://www.tpointtech.com/mongodb-interview-questions"),
    ("JavaTPoint", "Operating Systems", "interview", "https://www.tpointtech.com/operating-system-interview-questions"),
    ("JavaTPoint", "Computer Networks", "interview", "https://www.tpointtech.com/computer-network-interview-questions"),
    ("JavaTPoint", "Cyber Security", "interview", "https://www.tpointtech.com/cyber-security-interview-questions"),
    ("JavaTPoint", "Cloud Computing", "interview", "https://www.tpointtech.com/cloud-computing-interview-questions"),
    ("JavaTPoint", "Machine Learning", "interview", "https://www.tpointtech.com/machine-learning-interview-questions"),
    ("JavaTPoint", "Artificial Intelligence", "interview", "https://www.tpointtech.com/artificial-intelligence-interview-questions"),
    ("JavaTPoint", "Data Science", "interview", "https://www.tpointtech.com/data-science-interview-questions"),
    ("JavaTPoint", "HTML", "interview", "https://www.tpointtech.com/html-interview-questions"),
    ("JavaTPoint", "CSS", "interview", "https://www.tpointtech.com/css-interview-questions"),
    ("JavaTPoint", "JavaScript", "interview", "https://www.tpointtech.com/javascript-interview-questions"),
    ("JavaTPoint", "React", "interview", "https://www.tpointtech.com/react-interview-questions"),
    ("JavaTPoint", "Angular", "interview", "https://www.tpointtech.com/angular-interview-questions"),
    ("JavaTPoint", "Web Development", "interview", "https://www.tpointtech.com/web-developer-interview-questions"),
    ("JavaTPoint", "Android and Mobile Development", "interview", "https://www.tpointtech.com/android-interview-questions"),
    ("JavaTPoint", "Software Testing", "interview", "https://www.tpointtech.com/qa-interview-questions"),
    ("JavaTPoint", "Manual Testing", "interview", "https://www.tpointtech.com/manual-testing-interview-questions"),
    ("JavaTPoint", "Automation Testing", "interview", "https://www.tpointtech.com/automation-testing-interview-questions"),
    ("JavaTPoint", "Selenium", "interview", "https://www.tpointtech.com/selenium-interview-questions"),
    ("JavaTPoint", "TestNG", "interview", "https://www.tpointtech.com/testng-interview-questions"),
    ("JavaTPoint", "DevOps", "interview", "https://www.tpointtech.com/devops-interview-questions"),
    ("JavaTPoint", "Git", "interview", "https://www.tpointtech.com/git-interview-questions"),
    ("JavaTPoint", "Docker", "interview", "https://www.tpointtech.com/docker-interview-questions"),
    ("JavaTPoint", "Kubernetes", "interview", "https://www.tpointtech.com/kubernetes-interview-questions"),
    ("JavaTPoint", "Jenkins", "interview", "https://www.tpointtech.com/jenkins-interview-questions"),
    ("JavaTPoint", "Ansible", "interview", "https://www.tpointtech.com/ansible-interview-questions"),
    ("JavaTPoint", "Terraform", "interview", "https://www.tpointtech.com/terraform-interview-questions"),
    ("JavaTPoint", "DBMS", "quiz", "https://www.tpointtech.com/dbms-mcq"),
    ("JavaTPoint", "SQL", "quiz", "https://www.tpointtech.com/sql-mcq"),
    ("JavaTPoint", "Operating Systems", "quiz", "https://www.tpointtech.com/operating-system-mcq"),
    ("JavaTPoint", "Computer Networks", "quiz", "https://www.tpointtech.com/computer-network-mcq"),
    ("JavaTPoint", "Cyber Security", "quiz", "https://www.tpointtech.com/cyber-security-mcq"),
    ("JavaTPoint", "Cloud Computing", "quiz", "https://www.tpointtech.com/cloud-computing-mcq"),
    ("JavaTPoint", "Machine Learning", "quiz", "https://www.tpointtech.com/machine-learning-mcq"),
    ("JavaTPoint", "Artificial Intelligence", "quiz", "https://www.tpointtech.com/artificial-intelligence-mcq"),
    ("JavaTPoint", "HTML", "quiz", "https://www.tpointtech.com/html-mcq"),
    ("JavaTPoint", "CSS", "quiz", "https://www.tpointtech.com/css-mcq"),
    ("JavaTPoint", "JavaScript", "quiz", "https://www.tpointtech.com/javascript-mcq"),
    ("JavaTPoint", "Android and Mobile Development", "quiz", "https://www.tpointtech.com/android-mcq"),
    ("JavaTPoint", "Software Testing", "quiz", "https://www.tpointtech.com/software-testing-mcq"),
    ("JavaTPoint", "DevOps", "quiz", "https://www.tpointtech.com/devops-mcq"),
    ("InterviewBit", "Cyber Security", "interview", "https://www.interviewbit.com/cyber-security-interview-questions/"),
    ("InterviewBit", "DBMS", "interview", "https://www.interviewbit.com/dbms-interview-questions/"),
    ("InterviewBit", "System Design", "interview", "https://www.interviewbit.com/system-design-interview-questions/"),
    ("InterviewBit", "Machine Learning", "interview", "https://www.interviewbit.com/machine-learning-interview-questions/"),
    ("InterviewBit", "Computer Networks", "interview", "https://www.interviewbit.com/networking-interview-questions/"),
    ("InterviewBit", "Operating Systems", "interview", "https://www.interviewbit.com/operating-system-interview-questions/"),
    ("GeeksForGeeks", "Cloud Computing", "interview", "https://www.geeksforgeeks.org/interview-experiences/cloud-computing-interview-questions/"),
    ("GeeksForGeeks", "Cloud Computing", "interview", "https://www.geeksforgeeks.org/cloud-computing-interview-questions/"),
]


def _question_records(html: str, source: str, category: str, content_kind: str, page_url: str):
    soup = BeautifulSoup(html, "html.parser")
    for node in soup.find_all(["script", "style", "noscript", "svg", "nav", "footer"]):
        node.decompose()
    records = []
    for heading in soup.find_all(["h2", "h3", "h4"]):
        title = " ".join(heading.stripped_strings).strip(" #.-")
        if len(title) < 12 or len(title) > 200:
            continue
        lowered = title.lower()
        if not ("?" in title or lowered.startswith(("what ", "how ", "why ", "explain ", "define ", "which ", "when ", "difference ", "q"))):
            continue
        chunks = []
        for sibling in heading.find_next_siblings():
            if sibling.name in {"h2", "h3", "h4"}:
                break
            for block in sibling.find_all(["p", "li", "pre"], recursive=True) if sibling.name not in {"p", "li", "pre"} else [sibling]:
                value = " ".join(block.stripped_strings)
                if value:
                    chunks.append(value)
            if sum(map(len, chunks)) >= 1800:
                break
        answer = "\n".join(chunks)[:5000]
        if not answer:
            continue
        tags = [category, "Theory", source]
        records.append({
            "title": title[:200],
            "raw_text": f"Question: {title}\n\nReference material: {answer}",
            "source": source,
            "source_url": page_url,
            "tags": tags[:15],
            "hints": [],
            "source_metadata": {"provider": source, "category": category, "content_type": "theory", "content_kind": content_kind, "original_title": title, "tags": tags, "hints": []},
        })
    return records


def fetch_theory_batch(limit=8, session=None, today=None):
    """Fetch a date-rotated batch across providers; failures are isolated per page/host."""
    if limit <= 0:
        return []
    session = session or requests.Session()
    session.headers.update({"User-Agent": "JobWayScraper/1.0 (+https://github.com/joythomasl/jobway)"})
    day = (today or date.today()).toordinal()
    grouped = {}
    providers = list(dict.fromkeys(item[0] for item in THEORY_SOURCES))
    for provider in providers:
        entries = [entry for entry in THEORY_SOURCES if entry[0] == provider]
        offset = day % len(entries)
        grouped[provider] = entries[offset:] + entries[:offset]
    output, failed_hosts, visited = [], set(), set()
    provider_target = (limit + len(providers) - 1) // len(providers)
    while len(output) < limit and any(grouped.values()):
        for provider in providers:
            if not grouped[provider] or len(output) >= limit:
                continue
            source, category, kind, url = grouped[provider].pop(0)
            host = urlparse(url).hostname
            if host in failed_hosts or url in visited:
                continue
            visited.add(url)
            try:
                response = session.get(url, timeout=15, allow_redirects=True)
                if response.status_code in {403, 429}:
                    failed_hosts.add(host)
                    continue
                response.raise_for_status()
                final_url = urlparse(response.url)
                if final_url.scheme != "https" or final_url.hostname != host:
                    failed_hosts.add(host)
                    continue
                records = _question_records(response.text, source, category, kind, response.url)
                provider_count = sum(1 for record in output if record["source"] == provider)
                remaining_for_provider = max(0, provider_target - provider_count)
                output.extend(records[: min(remaining_for_provider, limit - len(output))])
                # Discover at most two narrowly related pages on the same HTTPS host.
                seed_terms = set(urlparse(url).path.lower().replace("-", " ").split())
                related = []
                for anchor in BeautifulSoup(response.text, "html.parser").find_all("a", href=True):
                    candidate = urljoin(response.url, anchor["href"])
                    parsed = urlparse(candidate)
                    path = parsed.path.lower()
                    if parsed.scheme == "https" and parsed.hostname == host and ("question" in path or "tutorial" in path) and any(term in path for term in seed_terms if len(term) > 3):
                        related.append(candidate)
                for related_url in list(dict.fromkeys(related))[:2]:
                    if related_url in visited or len(output) >= limit:
                        continue
                    visited.add(related_url)
                    try:
                        child = session.get(related_url, timeout=15, allow_redirects=True)
                        child_url = urlparse(child.url)
                        if child.status_code == 200 and child_url.scheme == "https" and child_url.hostname == host:
                            provider_count = sum(1 for record in output if record["source"] == provider)
                            remaining_for_provider = max(0, provider_target - provider_count)
                            child_records = _question_records(child.text, source, category, kind, child.url)
                            output.extend(child_records[: min(remaining_for_provider, limit - len(output))])
                    except requests.RequestException:
                        continue
            except requests.ConnectionError as exc:
                print(f"Source fetch failed ({provider}/{category}): {type(exc).__name__}")
                failed_hosts.add(host)
            except requests.Timeout as exc:
                print(f"Source fetch timed out ({provider}/{category})")
                failed_hosts.add(host)
            except requests.HTTPError as exc:
                print(f"Source page unavailable ({provider}/{category}): HTTP {exc.response.status_code if exc.response is not None else 'error'}")
            except requests.RequestException as exc:
                print(f"Source request failed ({provider}/{category}): {type(exc).__name__}")
    return output[:limit]

class BaseScraper:
    def __init__(self, source_name: str, category: str):
        self.source_name = source_name
        self.category = category
        self.headers = {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
        }

    def fetch_page(self, url: str) -> str:
        try:
            response = requests.get(url, headers=self.headers, timeout=10)
            response.raise_for_status()
            return response.text
        except Exception as e:
            print(f"Error fetching {url}: {e}")
            return ""

    def parse(self, html: str, url: str) -> List[Dict]:
        raise NotImplementedError

    def scrape(self, url: str) -> List[Dict]:
        print(f"Scraping {url} via {self.source_name} scraper...")
        html = self.fetch_page(url)
        if not html:
            return []
        return self.parse(html, url)
        
    def generate_metadata(self, question: str, answer: str) -> Dict:
        return {
            "concise_answer": answer[:150] + "..." if len(answer) > 150 else answer,
            "expected_keywords": [],
            "expected_concepts": [],
            "scoring_rubric": {
                "max_score": 100,
                "criteria": ["Explains core concept (50 pts)", "Provides relevant technical details (50 pts)"]
            }
        }

class JavaTPointScraper(BaseScraper):
    def __init__(self, category: str):
        super().__init__("JavaTPoint", category)

    def parse(self, html: str, url: str) -> List[Dict]:
        soup = BeautifulSoup(html, 'html.parser')
        results = []
        questions = soup.find_all('h3', class_='h3')
        for q_tag in questions:
            question_text = q_tag.get_text(strip=True).lstrip('0123456789.) ')
            answer_text = ""
            sibling = q_tag.find_next_sibling()
            while sibling and sibling.name not in ['h3', 'h2']:
                if sibling.name == 'p':
                    answer_text += sibling.get_text(strip=True) + " "
                sibling = sibling.find_next_sibling()
                
            if answer_text:
                metadata = self.generate_metadata(question_text, answer_text)
                results.append({
                    "title": question_text[:200],
                    "description": f"**Question:**\n{question_text}\n\n**Source:** {self.source_name}",
                    "category": self.category,
                    "metadata": {
                        "detailed_answer": answer_text.strip(),
                        "concise_answer": metadata["concise_answer"],
                        "scoring_rubric": metadata["scoring_rubric"]
                    }
                })
        return results

class InterviewBitScraper(BaseScraper):
    def __init__(self, category: str):
        super().__init__("InterviewBit", category)

    def parse(self, html: str, url: str) -> List[Dict]:
        soup = BeautifulSoup(html, 'html.parser')
        results = []
        sections = soup.find_all('section')
        for section in sections:
            q_tag = section.find('h3')
            if not q_tag:
                continue
            question_text = q_tag.get_text(strip=True)
            answer_div = section.find('div', class_=lambda x: x and 'answer' in x) 
            if not answer_div:
                answer_div = section.find('article')
                
            if answer_div:
                answer_text = answer_div.get_text(separator=' ', strip=True)
                metadata = self.generate_metadata(question_text, answer_text)
                results.append({
                    "title": question_text[:200],
                    "description": f"**Question:**\n{question_text}\n\n**Source:** {self.source_name}",
                    "category": self.category,
                    "metadata": {
                        "detailed_answer": answer_text,
                        "concise_answer": metadata["concise_answer"],
                        "scoring_rubric": metadata["scoring_rubric"]
                    }
                })
        return results

class GeeksForGeeksScraper(BaseScraper):
    def __init__(self, category: str):
        super().__init__("GeeksForGeeks", category)

    def parse(self, html: str, url: str) -> List[Dict]:
        soup = BeautifulSoup(html, 'html.parser')
        results = []
        # GFG usually uses article tags or text within main body, let's keep it broad
        # For specific question lists, they might use h3 or strong tags
        content_div = soup.find('div', class_='text')
        if not content_div:
            return results
            
        paragraphs = content_div.find_all(['p', 'h3'])
        current_q = None
        current_ans = ""
        
        for p in paragraphs:
            strong = p.find('strong')
            if p.name == 'h3' or (strong and p.get_text().strip().startswith(('Q', '1.', '2.', '3.'))):
                if current_q and current_ans:
                    metadata = self.generate_metadata(current_q, current_ans)
                    results.append({
                        "title": current_q[:200],
                        "description": f"**Question:**\n{current_q}\n\n**Source:** {self.source_name}",
                        "category": self.category,
                        "metadata": {
                            "detailed_answer": current_ans.strip(),
                            "concise_answer": metadata["concise_answer"],
                            "scoring_rubric": metadata["scoring_rubric"]
                        }
                    })
                current_q = p.get_text(strip=True)
                current_ans = ""
            elif current_q:
                current_ans += p.get_text(strip=True) + " "
                
        # push last one
        if current_q and current_ans:
            metadata = self.generate_metadata(current_q, current_ans)
            results.append({
                "title": current_q[:200],
                "description": f"**Question:**\n{current_q}\n\n**Source:** {self.source_name}",
                "category": self.category,
                "metadata": {
                    "detailed_answer": current_ans.strip(),
                    "concise_answer": metadata["concise_answer"],
                    "scoring_rubric": metadata["scoring_rubric"]
                }
            })
            
        return results

class SimplilearnScraper(BaseScraper):
    def __init__(self, category: str):
        super().__init__("Simplilearn", category)

    def parse(self, html: str, url: str) -> List[Dict]:
        soup = BeautifulSoup(html, 'html.parser')
        results = []
        
        # Simplilearn typically uses article or content divs, with headings for questions
        content_div = soup.find('div', class_='article-body')
        if not content_div:
            content_div = soup
            
        headings = content_div.find_all(['h2', 'h3'])
        
        for h in headings:
            question_text = h.get_text(strip=True)
            if not question_text.lower().startswith(('q', 'what', 'how', 'explain', 'why', 'name', 'list', 'define', '1', '2', '3', '4', '5', '6', '7', '8', '9')):
                continue
                
            answer_text = ""
            sibling = h.find_next_sibling()
            
            while sibling and sibling.name not in ['h2', 'h3']:
                if sibling.name == 'p':
                    answer_text += sibling.get_text(strip=True) + " "
                elif sibling.name == 'ul' or sibling.name == 'ol':
                    for li in sibling.find_all('li'):
                        answer_text += "- " + li.get_text(strip=True) + "\n"
                sibling = sibling.find_next_sibling()
                
            if answer_text.strip():
                metadata = self.generate_metadata(question_text, answer_text)
                results.append({
                    "title": question_text[:200],
                    "description": f"**Question:**\n{question_text}\n\n**Source:** {self.source_name}",
                    "category": self.category,
                    "metadata": {
                        "detailed_answer": answer_text.strip(),
                        "concise_answer": metadata["concise_answer"],
                        "scoring_rubric": metadata["scoring_rubric"]
                    }
                })
        return results

def main():
    from dotenv import load_dotenv
    from feeder_client import FeederClient, FeederError, stable_external_id

    load_dotenv(Path(__file__).resolve().parent.parent / "backend" / ".env")
    parser = argparse.ArgumentParser(description="Fetch and submit a rotating theory batch")
    parser.add_argument("limit", nargs="?", type=int, default=8)
    args = parser.parse_args()
    client = FeederClient()
    client.preflight()
    records = fetch_theory_batch(args.limit)
    failures = 0
    for record in records:
        record["external_id"] = stable_external_id(record["source"], record["source_url"], record["title"])
        try:
            result = client.ingest(record)
            print(f"Queued {record['source']} theory item: {result.get('questionId', 'accepted')}")
        except FeederError as error:
            failures += 1
            print(f"Submission failed for {record['source']} {record['source_url']}: {error}")
    print(f"Theory feeder complete: {len(records) - failures}/{len(records)} accepted")
    if not records or failures:
        raise SystemExit(1)

if __name__ == "__main__":
    main()
