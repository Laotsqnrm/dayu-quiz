# -*- coding: utf-8 -*-
"""从答辩手册 md 解析题库，生成 js/questions.js。"""
import re, json, io

MD = "../大禹1号_答辩终极版_合并手册.md"
OUT = "public/js/questions.js"

lines = io.open(MD, encoding="utf-8").read().splitlines()

questions = []
group = ""
i = 0
title_re = re.compile(r"^\*\*([A-M]\d+)\.([★▲●])\s*(.*?)\*\*$")
ans_re = re.compile(r"^\*\*口径(?:（[^）]*）)?：\*\*(.*)$")
group_re = re.compile(r"^###\s+([A-M])\.")

while i < len(lines):
    line = lines[i].strip()
    m = group_re.match(line)
    if m:
        group = m.group(1)
        i += 1
        continue
    t = title_re.match(line)
    if t:
        qid, prio, question = t.group(1), t.group(2), t.group(3).strip()
        answer, extra = "", ""
        j = i + 1
        while j < len(lines):
            l = lines[j].strip()
            if title_re.match(l) or group_re.match(l) or l.startswith("## "):
                break
            ma = ans_re.match(l)
            if ma:
                answer = ma.group(1).strip()
            elif l.startswith("> 补充："):
                extra = l.replace("> 补充：", "").strip()
            j += 1
        questions.append({
            "id": qid, "group": group, "priority": prio,
            "question": question, "answer": answer, "extra": extra,
        })
        i = j
        continue
    i += 1

# 去掉答案里残留的 markdown 加粗/转义
for q in questions:
    q["answer"] = q["answer"].replace("**", "").replace("\\*", "*")
    q["extra"] = q["extra"].replace("**", "").replace("\\*", "*")

body = "// 题库由手册自动生成，共 %d 题\nconst QUESTIONS = " % len(questions)
body += json.dumps(questions, ensure_ascii=False, indent=2) + ";\n"
body += "if (typeof module !== 'undefined') module.exports = { QUESTIONS };\n"

io.open(OUT, "w", encoding="utf-8").write(body)
print("生成题目数:", len(questions))
for g in "ABCDEFGHIJKLM":
    n = sum(1 for q in questions if q["group"] == g)
    if n:
        print(g, n)
