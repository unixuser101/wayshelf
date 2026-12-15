"""The help inside Wayshelf (More, Help and questions), made from the pages in help/.

    python tools/build_help.py

Reads help/*.html (the topics in the order of help/index.html, with their icons) and writes app/help.json. build.py runs
it too. To show an email address and a privacy policy of your own in the help, set CONTACT and PRIVACY below.
"""
import html
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
PAGES = HERE.parent
OUT = HERE.parent / 'app' / 'help.json'
CONTACT = ''          # an email address for people who are stuck
PRIVACY = ''          # the address of your privacy policy


def words(s):
    """A page's words, ready for the app: no screenshots or table of contents, links made to work there."""
    s = re.sub(r'<div class="shot">.*?</div></div>', '', s, flags=re.S)
    s = s.replace('<div class="clear"></div>', '').replace('{toc}', '')
    s = re.sub(r'href="(?:\{up\}help/)?([\w-]+)\.html(?:#[\w-]+)?"', lambda m: f'href="#/help/{m.group(1)}"'
               if (PAGES / 'help' / f'{m.group(1)}.html').is_file() else m.group(0), s)
    s = re.sub(r'href="#([\w-]+)"', 'href="#/help"', s)                 # a place on the same page: the page will do
    s = s
    s = re.sub(r'<a href="(https?://[^"]+)"', r'<a href="\1" target="_blank" rel="noopener"', s)
    return re.sub(r'\n{2,}', '\n', s).strip()


def build():
    index = (PAGES / 'help' / 'index.html').read_text(encoding='utf-8')
    topics = []
    for slug, icon, title, line in re.findall(r'<a class="card" href="([\w-]+)\.html"><div class="ico">(.*?)</div><h3>(.*?)</h3><p>(.*?)</p></a>', index):
        page = (PAGES / 'help' / f'{slug}.html').read_text(encoding='utf-8')
        body = re.search(r'<article class="prose">(.*)</article>', page, re.S)
        lead = re.search(r'<p class="lead">(.*?)</p>', page, re.S)
        topics.append({'id': slug, 'icon': icon, 'title': html.unescape(title), 'line': html.unescape(line),
                       'lead': words(lead.group(1)) if lead else '', 'html': words(body.group(1)) if body else ''})
    data = {'contact': CONTACT, 'privacy': PRIVACY, 'topics': topics}
    text = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    if not OUT.is_file() or OUT.read_text(encoding='utf-8') != text:
        OUT.write_text(text, encoding='utf-8', newline='\n')
    return len(topics)


if __name__ == '__main__':
    print(f'Help: {build()} topics -> {OUT}')
