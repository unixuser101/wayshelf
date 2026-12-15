"""The user guide for people reading on GitHub, docs/GUIDE.md, made from the same pages as the help inside the app (help/).

    python tools/build_guide.py

Run it after changing a help page, so the two say the same.
"""
import re
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HELP, OUT = ROOT / 'help', ROOT / 'docs' / 'GUIDE.md'
MARK = {'b': '**', 'strong': '**', 'i': '*', 'em': '*'}


class Markdown(HTMLParser):
    """The few tags the help pages use, as Markdown."""

    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.out, self.text, self.lists, self.links, self.tip, self.bullet = [], '', [], [], 0, ''

    def flush(self):
        words = re.sub(r'\s+', ' ', self.text).strip()
        self.text = ''
        if not words:
            return
        if self.lists:
            pad = ''.join(' ' * len(b) for _, b in self.lists[:-1])
            kind, bullet = self.lists[-1]
            self.out.append((pad + (self.bullet or ' ' * len(bullet)) + words, bool(self.bullet)))
            self.bullet = ''
        else:
            self.out.append((('> ' if self.tip else '') + words, False))

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in ('ul', 'ol'):
            self.flush(); self.lists.append([0, '- ' if tag == 'ul' else '1. '])
        elif tag == 'li':
            self.flush(); self.lists[-1][0] += 1
            if self.lists[-1][1] != '- ':
                self.lists[-1][1] = f'{self.lists[-1][0]}. '
            self.bullet = self.lists[-1][1]
        elif tag in ('p', 'details'):
            self.flush()
        elif tag == 'summary':
            self.flush(); self.text = '**'
        elif tag in ('h2', 'h3'):
            self.flush()
            if a.get('id'):
                self.out.append((f'<a id="{a["id"]}"></a>', False))
            self.text = '### ' if tag == 'h2' else '#### '
        elif tag == 'div':
            self.flush(); self.tip += 'tip' in a.get('class', '') or self.tip > 0
        elif tag == 'a':
            self.links.append(a.get('href', '')); self.text += '['
        elif tag == 'br':
            self.text += ' '
        elif tag in MARK or (tag == 'span' and a.get('class') == 'ui'):
            self.text += MARK.get(tag, '**')

    def handle_endtag(self, tag):
        if tag in ('ul', 'ol'):
            self.flush(); self.lists.pop()
        elif tag in ('li', 'p', 'h2', 'h3', 'details'):
            self.flush()
        elif tag == 'summary':
            self.text = self.text.rstrip() + '**'; self.flush()
        elif tag == 'div':
            self.flush(); self.tip = max(0, self.tip - 1)
        elif tag == 'a':
            href = self.links.pop()
            page = re.fullmatch(r'([\w-]+)\.html(?:#[\w-]+)?', href)
            self.text += f'](#{page.group(1)})' if page else f']({href})'
        elif tag in MARK or tag == 'span':
            self.text += MARK.get(tag, '**')

    def handle_data(self, data):
        self.text += data

    def result(self):
        self.flush()
        lines, last = [], False
        for line, item in self.out:
            if lines and not (item and last):
                lines.append('')
            lines.append(line); last = item
        return '\n'.join(lines)


def markdown(fragment):
    m = Markdown(); m.feed(fragment.replace('{toc}', '').replace('<div class="clear"></div>', '')); m.close()
    return m.result()


def build():
    index = (HELP / 'index.html').read_text(encoding='utf-8')
    cards = re.findall(r'<a class="card" href="([\w-]+)\.html"><div class="ico">(.*?)</div><h3>(.*?)</h3><p>(.*?)</p></a>', index)
    out = ['# How to use Wayshelf', '', 'The same guide is inside the app: **More**, then **Help and questions**.', '']
    out += [f'- {icon} [{title}](#{slug}): {line[0].lower() + line[1:]}' for slug, icon, title, line in cards]
    for slug, icon, title, _ in cards:
        page = (HELP / f'{slug}.html').read_text(encoding='utf-8')
        lead = re.search(r'<p class="lead">(.*?)</p>', page, re.S)
        body = re.search(r'<article class="prose">(.*)</article>', page, re.S).group(1)
        out += ['', f'<a id="{slug}"></a>', '', f'## {icon} {title}', '', markdown(lead.group(1)) if lead else '', '', markdown(body)]
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text('\n'.join(out) + '\n', encoding='utf-8', newline='\n')
    return len(cards)


if __name__ == '__main__':
    print(f'Guide: {build()} topics -> {OUT}')
