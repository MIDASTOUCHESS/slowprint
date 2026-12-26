"""Encrypted, read-only backup of the public and auth schemas.
Python 3.12+, PostgreSQL client >= 17, GnuPG. Run locally.
No password or unencrypted dump is written to disk by this script.
"""
import argparse
import datetime as dt
import getpass
import hashlib
import os
from pathlib import Path
import re
import shutil
import subprocess as sp
import sys
import uuid

PROJECT = 'lbbnwqaumxjfjlyflucq'

def executable(name):
    x = shutil.which(name)
    if not x:
        raise RuntimeError(f'Nie znaleziono {name} w PATH.')
    return x

def verify(path):
    gpg, restore = executable('gpg'), executable('pg_restore')
    with sp.Popen([gpg, '--decrypt', str(path)], stdout=sp.PIPE) as decrypt:
        with sp.Popen([restore, '--list'], stdin=decrypt.stdout,
                      stdout=sp.DEVNULL) as inspect:
            decrypt.stdout.close()
            rc = inspect.wait()
        drc = decrypt.wait()
    if rc or drc:
        raise RuntimeError('Weryfikacja archiwum nieudana.')
    print('Odszyfrowanie i odczyt spisu pg_restore: OK. Nie wykonano restore.')

def backup(args):
    gpg, dump = executable('gpg'), executable('pg_dump')
    version=sp.check_output([dump,'--version'],text=True)
    match=re.search(r'\b(\d+)\.\d+',version)
    if not match or int(match[1])<17:
        raise RuntimeError('Wymagany klient PostgreSQL 17 lub nowszy.')
    if not re.fullmatch(r'[A-Fa-f0-9]{40}|[A-Fa-f0-9]{64}',args.recipient):
        raise RuntimeError('Podaj pełny odcisk palca własnego klucza GPG, nie adres e-mail.')
    fingerprint=args.recipient.upper()
    keyinfo=sp.check_output([gpg,'--batch','--with-colons','--list-keys',fingerprint],text=True)
    if not any(x.startswith('fpr:') and x.split(':')[9].upper()==fingerprint for x in keyinfo.splitlines()):
        raise RuntimeError('Nie znaleziono klucza o takim odcisku.')
    direct=args.host==f'db.{PROJECT}.supabase.co' and args.db_user=='postgres'
    pooler=args.host.endswith('.pooler.supabase.com') and args.db_user==f'postgres.{PROJECT}'
    if not (direct or pooler) or args.port!=5432:
        raise RuntimeError('Użyj Direct connection lub Session pooler (port 5432) dla projektu SlowPrint.')
    ca=args.ca.resolve(strict=True)
    folder=args.out.resolve()
    folder.mkdir(parents=True,exist_ok=True)
    stamp=dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')+'-'+uuid.uuid4().hex[:8]
    final=folder/f'slowprint-db-{stamp}.dump.gpg'
    partial=folder/(final.name+'.partial')
    env=os.environ.copy()
    # Do not let inherited libpq connection parameters redirect the backup.
    for name in list(env):
        if name.startswith('PG'):
            env.pop(name)
    env.update(PGHOST=args.host,PGPORT=str(args.port),PGUSER=args.db_user,
               PGDATABASE='postgres',PGSSLMODE='verify-full',PGSSLROOTCERT=str(ca),
               PGCONNECT_TIMEOUT='15',PGPASSWORD=getpass.getpass('Hasło bazy (lokalnie, nie w czacie): '))
    try:
        # pg_dump outputs its custom archive on stdout. GPG consumes the bytes directly.
        with partial.open('xb') as output:
            with sp.Popen([dump,'--no-password','--format=custom','--schema=public','--schema=auth'],
                          env=env,stdout=sp.PIPE) as source:
                env.pop('PGPASSWORD',None)
                with sp.Popen([gpg,'--batch','--no-tty','--trust-model','always','--encrypt',
                              '--recipient',fingerprint],stdin=source.stdout,stdout=output) as encrypt:
                    source.stdout.close()
                    enc_rc=encrypt.wait()
                dump_rc=source.wait()
            output.flush()
            os.fsync(output.fileno())
        if enc_rc or dump_rc or partial.stat().st_size==0:
            raise RuntimeError('pg_dump lub GPG zakończył się błędem.')
        partial.rename(final)
        with final.open('rb') as encrypted_file:
            digest=hashlib.file_digest(encrypted_file,'sha256').hexdigest()
        final.with_suffix(final.suffix+'.sha256').write_text(f'{digest}  {final.name}\n',encoding='utf-8')
        print('Zaszyfrowana kopia:',final)
        print('SHA256:',digest)
        print('Sprawdź odczyt: py backup_slowprint.py --verify "'+str(final)+'"')
    finally:
        env.pop('PGPASSWORD',None)
        if partial.exists():
            partial.unlink()

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--verify',type=Path)
    parser.add_argument('--host')
    parser.add_argument('--port',type=int,default=5432)
    parser.add_argument('--db-user')
    parser.add_argument('--ca',type=Path)
    parser.add_argument('--recipient')
    parser.add_argument('--out',type=Path)
    args=parser.parse_args()
    if args.verify:
        verify(args.verify.resolve(strict=True))
    else:
        if not all((args.host,args.db_user,args.ca,args.recipient,args.out)):
            parser.error('Wymagane: --host --db-user --ca --recipient --out')
        backup(args)

if __name__=='__main__':
    try: main()
    except (OSError,RuntimeError,sp.SubprocessError) as exc:
        print(f'BŁĄD: {exc}',file=sys.stderr)
        sys.exit(1)
