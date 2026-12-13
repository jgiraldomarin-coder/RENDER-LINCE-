;; Convertidor DWG -> GLB, parte de AutoCAD (corre en accoreconsole sobre una COPIA del dibujo).
;; Deja en la carpeta de trabajo:
;;   s_N.stl      un archivo por cada solido 3D (las superficies se engruesan y se vuelven solidos)
;;   solidos.txt  "s_N.stl|capa"
;;   caras.obj    caras 3D (3DFACE, mallas y polycaras explotadas), un objeto "L<n>" por capa
;;   capas.txt    "n|capa"
;;   info.txt     unidades del dibujo y conteos
;; Solo exporta lo que esta en capas visibles (encendidas y sin inutilizar) del espacio modelo.

(defun cv:pt (p)
  (setq cv:vi (1+ cv:vi))
  (write-line (strcat "v " (rtos (car p) 2 6) " " (rtos (cadr p) 2 6) " " (rtos (caddr p) 2 6)) cv:obj))

(defun cv:lidx (lay / a n)
  (if (setq a (assoc lay cv:lays))
    (cdr a)
    (progn (setq n (length cv:lays) cv:lays (cons (cons lay n) cv:lays)) n)))

(defun cv:face (d / i a b c e)
  (setq i (cv:lidx (cdr (assoc 8 d))))
  (if (/= i cv:cur) (progn (write-line (strcat "o L" (itoa i)) cv:obj) (setq cv:cur i)))
  (setq a (cdr (assoc 10 d)) b (cdr (assoc 11 d)) c (cdr (assoc 12 d)) e (cdr (assoc 13 d)))
  (cv:pt a) (cv:pt b) (cv:pt c)
  (if (equal c e 1e-9)
    (write-line (strcat "f " (itoa (- cv:vi 2)) " " (itoa (1- cv:vi)) " " (itoa cv:vi)) cv:obj)
    (progn
      (cv:pt e)
      (write-line (strcat "f " (itoa (- cv:vi 3)) " " (itoa (- cv:vi 2)) " " (itoa (1- cv:vi)) " " (itoa cv:vi)) cv:obj))))

(defun cv:ocultas (/ r x)
  (setq x (tblnext "LAYER" T))
  (while x
    (if (or (minusp (cdr (assoc 62 x))) (= 1 (logand 1 (cdr (assoc 70 x)))))
      (setq r (cons (strcase (cdr (assoc 2 x))) r)))
    (setq x (tblnext "LAYER")))
  r)

(defun cv:visible (lay) (not (member (strcase lay) cv:ocu)))

(defun cv:exportar (out / ss i e d lay n k fn mn mx diag lst0 nsup nsupok nfail nfac sol)
  (setvar "CMDECHO" 0) (setvar "FILEDIA" 0) (setvar "QAFLAGS" 1) (setvar "FACETRES" 8)
  (setq cv:ocu (cv:ocultas) cv:lays nil cv:cur -1 cv:vi 0)
  (command "_.-LAYER" "_ON" "*" "_T" "*" "_U" "*" "")
  (command "_.UCS" "_W")
  ;; bloques: explotar hasta 10 niveles de anidamiento
  (setq k 0)
  (while (and (< k 10) (setq ss (ssget "_X" '((0 . "INSERT") (410 . "Model")))))
    (command "_.EXPLODE" ss "") (setq k (1+ k)))
  ;; mallas y polycaras -> caras 3D
  (if (setq ss (ssget "_X" '((-4 . "<OR") (0 . "MESH") (0 . "POLYLINE") (-4 . "OR>") (410 . "Model"))))
    (command "_.EXPLODE" ss ""))
  (command "_.ZOOM" "_E")
  (setq mn (getvar "EXTMIN") mx (getvar "EXTMAX") diag (distance mn mx))
  ;; superficies -> solidos delgados
  (setq ss (ssget "_X" '((0 . "*SURFACE") (410 . "Model"))) i 0 nsup 0 nsupok 0)
  (while (and ss (< i (sslength ss)))
    (setq e (ssname ss i) lst0 (entlast))
    (if (cv:visible (cdr (assoc 8 (entget e))))
      (progn
        (setq nsup (1+ nsup))
        (command "_.THICKEN" e "" (/ diag 2000.0))
        (if (not (eq lst0 (entlast))) (setq nsupok (1+ nsupok)))))
    (setq i (1+ i)))
  ;; STLOUT exige que todo quede en el octante positivo
  (command "_.MOVE" "_ALL" "" '(0.0 0.0 0.0) (mapcar '(lambda (v) (- (* 0.01 diag) v)) mn))
  ;; solidos -> STL
  (setq sol (open (strcat out "solidos.txt") "w" "utf8") n 0 nfail 0)
  (setq ss (ssget "_X" '((0 . "3DSOLID") (410 . "Model"))) i 0)
  (while (and ss (< i (sslength ss)))
    (setq e (ssname ss i) lay (cdr (assoc 8 (entget e))))
    (if (cv:visible lay)
      (progn
        (setq n (1+ n) fn (strcat out "s_" (itoa n) ".stl"))
        (command "_.STLOUT" e "" "_Y" fn)
        (if (findfile fn) (write-line (strcat "s_" (itoa n) ".stl|" lay) sol) (setq nfail (1+ nfail)))))
    (setq i (1+ i)))
  (close sol)
  ;; caras 3D -> OBJ
  (setq cv:obj (open (strcat out "caras.obj") "w" "utf8") nfac 0)
  (setq ss (ssget "_X" '((0 . "3DFACE") (410 . "Model"))) i 0)
  (while (and ss (< i (sslength ss)))
    (setq d (entget (ssname ss i)))
    (if (cv:visible (cdr (assoc 8 d))) (progn (cv:face d) (setq nfac (1+ nfac))))
    (setq i (1+ i)))
  (close cv:obj)
  (setq f (open (strcat out "capas.txt") "w" "utf8"))
  (foreach l cv:lays (write-line (strcat (itoa (cdr l)) "|" (car l)) f))
  (close f)
  (setq f (open (strcat out "info.txt") "w" "utf8"))
  (write-line (strcat "INSUNITS " (itoa (getvar "INSUNITS"))) f)
  (write-line (strcat "SOLIDOS " (itoa n)) f)
  (write-line (strcat "SOLIDOS_FALLIDOS " (itoa nfail)) f)
  (write-line (strcat "SUPERFICIES " (itoa nsup)) f)
  (write-line (strcat "SUPERFICIES_OK " (itoa nsupok)) f)
  (write-line (strcat "CARAS " (itoa nfac)) f)
  (write-line (strcat "CAPAS_OCULTAS " (itoa (length cv:ocu))) f)
  (write-line "FIN 1" f)
  (close f)
  (princ))
