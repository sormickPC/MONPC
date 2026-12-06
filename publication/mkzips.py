"""Fabrique les TROIS zips de sormick Cloud (voir NOTES-DEVELOPPEUR.md, §6).
RÈGLE : aucun fichier .md dans les zips du site (privé et public) ; tous les .md sont dans documents-md-et-tutoriels.zip.
Usage : python3 mkzips.py [dossier_du_site] [dossier_modele_public] [dossier_de_sortie]
Privé  : virtual-desktop-github.zip  (tout le dossier, à plat, + publication/)
Public : sormick-cloud-public.zip    (dossier sormick-cloud/ ; config.js et worker.js remplacés)
Docs   : documents-md-et-tutoriels.zip (tous les .md + PDF des tutoriels + README de la version publique)"""
import os, sys, time, zipfile
H = os.path.dirname(os.path.abspath(__file__))
SRC = sys.argv[1] if len(sys.argv) > 1 else '/mnt/user-data/outputs/github-upload'
OLDPUB = sys.argv[2] if len(sys.argv) > 2 else os.path.join(H, 'modele-public')
OUT = sys.argv[3] if len(sys.argv) > 3 else '/mnt/user-data/outputs'
SUBDIRS = ['Pense-Bete']                                   # sous-dossiers du site à inclure
NEVER_PUBLIC = {'worker-cloudflare-sormickpc.app.js', 'NOTES-DEVELOPPEUR.md'}
skip = lambda f: f.startswith('zz-') or f.endswith('.tmp') or f == '.DS_Store' or f.lower().endswith('.md')   # pas de .md dans les zips du site
files = sorted(f for f in os.listdir(SRC) if os.path.isfile(os.path.join(SRC, f)) and not skip(f))
sub = [d + '/' + f for d in SUBDIRS for f in sorted(os.listdir(os.path.join(SRC, d))) if os.path.isfile(os.path.join(SRC, d, f)) and not skip(f)]
def add(z, prefix, name, data=None, src=None):
    zi = zipfile.ZipInfo(prefix + name); zi.compress_type = zipfile.ZIP_DEFLATED; zi.external_attr = 0o644 << 16; zi.date_time = time.localtime()[:6]
    z.writestr(zi, data if data is not None else open(src, 'rb').read())
# --- privé
tmp = OUT + '/vd-priv.tmp.zip'
with zipfile.ZipFile(tmp, 'w') as z:
    for f in files + sub: add(z, '', f, src=os.path.join(SRC, f))
    add(z, 'publication/', 'mkzips.py', src=os.path.join(H, 'mkzips.py'))
    for f in sorted(os.listdir(OLDPUB)):
        if not f.lower().endswith('.md'): add(z, 'publication/modele-public/', f, src=os.path.join(OLDPUB, f))
os.replace(tmp, OUT + '/virtual-desktop-github.zip')
# --- public
cfg = open(OLDPUB + '/config.js', 'rb').read(); wk = open(OLDPUB + '/worker.js', 'rb').read()
rd = open(SRC + '/README.md', encoding='utf-8').read()
l_old_contact = [l for l in rd.split('\n') if l.startswith('Dans *À propos*, « Contactez-moi. »')]
l_old_cfg = [l for l in rd.split('\n') if l.startswith('- `config.js` ne contient **plus**')]
pub = open(OLDPUB + '/README.md', encoding='utf-8').read().split('\n')
new_contact = [l for l in pub if l.startswith('Dans *À propos*, le lien')][0]
new_cfg = [l for l in pub if l.startswith('- `config.js` ne contient ni')][0]
assert l_old_contact and l_old_cfg
rd = rd.replace(l_old_contact[0], new_contact).replace(l_old_cfg[0], new_cfg)
tmp = OUT + '/sc-pub.tmp.zip'
with zipfile.ZipFile(tmp, 'w') as z:
    for f in files:
        if f in NEVER_PUBLIC: continue
        if f == 'config.js': add(z, 'sormick-cloud/', f, data=cfg)
        elif f == 'worker.js': add(z, 'sormick-cloud/', f, data=wk)
        else: add(z, 'sormick-cloud/', f, src=os.path.join(SRC, f))
    for f in sub: add(z, 'sormick-cloud/', f, src=os.path.join(SRC, f))
os.replace(tmp, OUT + '/sormick-cloud-public.zip')
print('ok', len(files), 'fichiers +', len(sub), 'dans les sous-dossiers')
# --- documents : tous les .md (dossier du site + Reddit) + PDF des tutoriels + README de la version publique + modèle de README public
tmp = OUT + '/docs.tmp.zip'
mds = sorted(f for f in os.listdir(SRC) if f.lower().endswith('.md') and os.path.isfile(os.path.join(SRC, f)))
extra = sorted(f for f in os.listdir(OUT) if os.path.isfile(os.path.join(OUT, f)) and (f.startswith('REDDIT-') and f.endswith('.md') or f.startswith(('Etape-7b-', 'Tutoriel-rclone-')) and f.endswith('.txt') or f.startswith(('Tutoriel-Pense-Bete', 'Tutorial-Pense-Bete')) and f.endswith('.pdf')))
with zipfile.ZipFile(tmp, 'w') as z:
    for f in mds: add(z, '', f, src=os.path.join(SRC, f))
    for f in extra: add(z, '', f, src=os.path.join(OUT, f))
    add(z, '', 'README-version-publique.md', data=rd.encode('utf-8'))
    add(z, 'publication/modele-public/', 'README.md', src=os.path.join(OLDPUB, 'README.md'))
os.replace(tmp, OUT + '/documents-md-et-tutoriels.zip')
print('docs', len(mds) + len(extra) + 2, 'fichiers')
