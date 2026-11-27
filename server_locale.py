"""Server locale per provare il sito: come `python -m http.server`, ma
- dice al browser di non tenere in memoria i file (cosi' vedi subito ogni modifica);
- supporta le richieste "Range" (un pezzo di file), che servono al browser per far partire il video
  da un punto preciso (senza, il video ripartirebbe sempre dall'inizio).
Uso:  python3 sito/server_locale.py   ->  http://localhost:8765"""
import http.server, os, re

os.chdir(os.path.dirname(os.path.abspath(__file__)))


class Server(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        self.send_header("Accept-Ranges", "bytes")
        super().end_headers()

    def send_head(self):
        self._resto = None
        intervallo = self.headers.get("Range")
        percorso = self.translate_path(self.path)
        m = re.match(r"bytes=(\d*)-(\d*)$", intervallo or "")
        if not m or not os.path.isfile(percorso):
            return super().send_head()
        dimensione = os.path.getsize(percorso)
        if m.group(1):
            inizio = int(m.group(1))
            fine = int(m.group(2)) if m.group(2) else dimensione - 1
        else:                                   # "bytes=-500": gli ultimi 500 byte
            inizio = max(0, dimensione - int(m.group(2) or 0))
            fine = dimensione - 1
        fine = min(fine, dimensione - 1)
        if inizio > fine:
            self.send_error(416)
            return None
        f = open(percorso, "rb")
        f.seek(inizio)
        self.send_response(206)
        self.send_header("Content-Type", self.guess_type(percorso))
        self.send_header("Content-Range", f"bytes {inizio}-{fine}/{dimensione}")
        self.send_header("Content-Length", str(fine - inizio + 1))
        self.end_headers()
        self._resto = fine - inizio + 1
        return f

    def copyfile(self, sorgente, destinazione):
        if not getattr(self, "_resto", None):
            return super().copyfile(sorgente, destinazione)
        resto = self._resto
        while resto > 0:
            blocco = sorgente.read(min(65536, resto))
            if not blocco:
                break
            destinazione.write(blocco)
            resto -= len(blocco)


import sys
PORTA = int(sys.argv[1]) if len(sys.argv) > 1 else 8765   # es. python3 server_locale.py 8780
http.server.ThreadingHTTPServer(("", PORTA), Server).serve_forever()
