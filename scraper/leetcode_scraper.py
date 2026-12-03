import time
import requests
from content_normalizer import html_to_markdown

class LeetCodeScraper:
    def __init__(self, timeout=10, session=None):
        self.url = "https://leetcode.com/graphql"
        self.timeout = timeout
        self.session = session or requests.Session()
        self.headers = {
            "Content-Type": "application/json",
            "User-Agent": "Mozilla/5.0"
        }

    def fetch_problem_list(self, limit=50, skip=0):
        query = """
        query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
          problemsetQuestionList: questionList(
            categorySlug: $categorySlug
            limit: $limit
            skip: $skip
            filters: $filters
          ) {
            total: totalNum
            questions: data {
              difficulty
              frontendQuestionId: questionFrontendId
              paidOnly: isPaidOnly
              title
              titleSlug
              topicTags {
                name
              }
            }
          }
        }
        """
        variables = {
            "categorySlug": "",
            "skip": skip,
            "limit": limit,
            "filters": {}
        }
        
        try:
            response = self.session.post(self.url, json={"query": query, "variables": variables}, headers=self.headers, timeout=self.timeout)
        except requests.RequestException as exc:
            print(f"LeetCode list request failed: {type(exc).__name__}")
            return []
        if response.status_code == 200:
            return response.json().get("data", {}).get("problemsetQuestionList", {}).get("questions", [])
        else:
            print(f"Error fetching problem list: {response.status_code}")
        return []

    def fetch_problem_details(self, title_slug):
        query = """
        query questionData($titleSlug: String!) {
          question(titleSlug: $titleSlug) {
            title
            titleSlug
            content
            isPaidOnly
            difficulty
            hints
            topicTags {
              name
            }
          }
        }
        """
        variables = {"titleSlug": title_slug}
        try:
            response = self.session.post(self.url, json={"query": query, "variables": variables}, headers=self.headers, timeout=self.timeout)
        except requests.RequestException as exc:
            print(f"LeetCode detail request failed for {title_slug}: {type(exc).__name__}")
            return {}
        if response.status_code == 200:
            return response.json().get("data", {}).get("question", {})
        else:
            print(f"Error fetching problem details for {title_slug}: {response.status_code}")
        return {}

    def fetch_problem_hints(self, title_slug):
        query = """
        query questionHints($titleSlug: String!) {
          question(titleSlug: $titleSlug) { hints }
        }
        """
        try:
            response = self.session.post(self.url, json={"query": query, "variables": {"titleSlug": title_slug}}, headers=self.headers, timeout=self.timeout)
            if response.status_code == 200:
                return response.json().get("data", {}).get("question", {}).get("hints", []) or []
        except requests.RequestException:
            pass
        return []

    def fetch_questions(self, limit=10):
        """
        High level function to fetch a list of questions with their details (including raw HTML content).
        """
        problems = self.fetch_problem_list(limit=limit)
        results = []
        for p in problems:
            # Skip paid-only problems
            if p.get("paidOnly"):
                continue
            
            title_slug = p.get("titleSlug")
            details = self.fetch_problem_details(title_slug)
            if not details or details.get("isPaidOnly"):
                continue
            
            # Format the output as requested by the plan
            tags = [tag.get("name") for tag in p.get("topicTags", [])]
            
            results.append({
                "title": p.get("title"),
                "titleSlug": title_slug,
                "difficulty": p.get("difficulty"),
                "tags": tags,
                "html_content": details.get("content"),
                "markdown_content": html_to_markdown(details.get("content", "")),
                "hints": details.get("hints") or self.fetch_problem_hints(title_slug),
                "source_url": f"https://leetcode.com/problems/{title_slug}/",
                "external_id": f"leetcode:{p.get('frontendQuestionId')}",
            })
            
            # small delay to prevent rate limiting
            time.sleep(0.5)
            
        return results

if __name__ == "__main__":
    scraper = LeetCodeScraper()
    print("Fetching 2 questions from LeetCode to test...")
    questions = scraper.fetch_questions(limit=2)
    for q in questions:
        print(f"Title: {q['title']}")
        print(f"Difficulty: {q['difficulty']}")
        print(f"Tags: {q['tags']}")
        content_len = len(q['html_content']) if q.get('html_content') else 0
        print(f"Content Length: {content_len} chars")
        if content_len > 0:
            print(f"Full Content:\n{q['html_content']}")
        print("-" * 50)
