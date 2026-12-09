#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SEMILLA SOCIAL GYSTE — Generador de la comunidad inicial de demostración.

Genera, solo con la biblioteca estándar de Python:
  - 100 perfiles de demostración (12 oficiales temáticos + 88 personales),
    todos ficticios y marcados con is_demo=true en el modelo de datos.
  - Contenido inicial original (publicaciones distintas por perfil según
    su tema y personalidad, historias con encuesta, comentarios) e
    interacciones de demostración (seguidores, likes, reacciones),
    todo marcado como demo en los datos.
  - 100 avatares gráficos ORIGINALES generados por código (degradado +
    motivos geométricos + iniciales; ningún rostro, ninguna foto), que
    sirven de reserva para los perfiles que no tengan cara fotorrealista
    generada por IA (ver datos/perfiles_foto.json y DISENO.md).
  - Exportación: datos/semilla.json y datos/semilla.sql (idempotente).

Determinista: misma semilla -> mismos datos e IDs en cada ejecución.
No usa correos de terceros, no envía mensajes, no genera gastos.
"""
import hashlib
import json
import math
import os
import random
import struct
import unicodedata
import uuid
import zlib
from datetime import datetime, timedelta, timezone

random.seed(20261209)
NS = uuid.UUID("676f7973-7465-6465-6d6f-000000000001")  # namespace propio
BASE = os.path.dirname(os.path.abspath(__file__))
FECHA_BASE = datetime(2026, 12, 8, 12, 0, 0, tzinfo=timezone.utc)


def uid(clave):
    """UUID determinista a partir de una clave textual."""
    return str(uuid.uuid5(NS, "gyste-demo:" + clave))


def slug(texto):
    t = unicodedata.normalize("NFKD", texto.lower())
    t = "".join(c for c in t if not unicodedata.combining(c))
    return "".join(c if c.isalnum() else "." for c in t).strip(".")


# ---------------------------------------------------------------------------
# Avatares gráficos de reserva: PNG escrito a mano (zlib + struct),
# degradado, motivos geométricos derivados del hash del perfil e
# iniciales en una fuente de píxeles 5x7 definida aquí.
# ---------------------------------------------------------------------------
FUENTE_5X7 = {
    "A": ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
    "B": ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
    "C": ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
    "D": ["11100", "10010", "10001", "10001", "10001", "10010", "11100"],
    "E": ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
    "F": ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
    "G": ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
    "H": ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
    "I": ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
    "J": ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
    "K": ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
    "L": ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
    "M": ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
    "N": ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
    "O": ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
    "P": ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
    "Q": ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
    "R": ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
    "S": ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
    "T": ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
    "U": ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
    "V": ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
    "W": ["10001", "10001", "10001", "10101", "10101", "10101", "01010"],
    "X": ["10001", "01010", "00100", "00100", "00100", "01010", "10001"],
    "Y": ["10001", "01010", "00100", "00100", "00100", "00100", "00100"],
    "Z": ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
    "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
    "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
    "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
    "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
    "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
    "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
    "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
    "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
    "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
    "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
}

PALETAS = [
    ((38, 70, 160), (120, 200, 255)), ((150, 40, 90), (255, 140, 170)),
    ((20, 120, 90), (140, 240, 190)), ((200, 110, 30), (255, 205, 120)),
    ((90, 50, 160), (190, 150, 255)), ((170, 40, 40), (255, 150, 130)),
    ((30, 130, 150), (150, 235, 245)), ((120, 140, 30), (215, 235, 140)),
    ((60, 60, 140), (160, 170, 255)), ((180, 80, 140), (250, 180, 220)),
    ((40, 100, 60), (170, 230, 150)), ((150, 100, 20), (245, 215, 140)),
]


def _mezcla(c1, c2, t):
    return tuple(int(a + (b - a) * t) for a, b in zip(c1, c2))


def generar_avatar(ruta, iniciales, clave):
    """Crea un PNG gráfico original 240x240 único por perfil."""
    W = H = 240
    h = hashlib.sha256(clave.encode("utf-8")).digest()
    c1, c2 = PALETAS[h[0] % len(PALETAS)]
    motivo = h[1] % 4
    px = bytearray(W * H * 3)

    def pon(x, y, color, alfa=1.0):
        if 0 <= x < W and 0 <= y < H:
            i = (y * W + x) * 3
            for k in range(3):
                px[i + k] = int(px[i + k] * (1 - alfa) + color[k] * alfa)

    for y in range(H):
        for x in range(W):
            t = (x + y) / (2 * (W - 1))
            i = (y * W + x) * 3
            px[i:i + 3] = bytes(_mezcla(c1, c2, t))

    if motivo == 0:  # círculos concéntricos
        cx, cy = 60 + h[2] % 120, 60 + h[3] % 120
        for r in range(90, 10, -20):
            col = _mezcla(c2, (255, 255, 255), 0.35)
            for a in range(0, 360, 2):
                pon(int(cx + r * math.cos(math.radians(a))),
                    int(cy + r * math.sin(math.radians(a))), col, 0.5)
    elif motivo == 1:  # barras diagonales
        for d in range(-H, W, 36):
            col = _mezcla(c1, (255, 255, 255), 0.30)
            for x in range(W):
                pon(x, x - d, col, 0.45)
                pon(x, x - d + 1, col, 0.45)
    elif motivo == 2:  # retícula de puntos
        col = _mezcla(c2, (255, 255, 255), 0.45)
        for gy in range(24, H, 34):
            for gx in range(24, W, 34):
                for dy in range(-3, 4):
                    for dx in range(-3, 4):
                        if dx * dx + dy * dy <= 9:
                            pon(gx + dx, gy + dy, col, 0.55)
    else:  # triángulos en esquinas
        col = _mezcla(c1, (0, 0, 0), 0.18)
        for i in range(70):
            for j in range(70 - i):
                pon(j, i, col, 0.5)
                pon(W - 1 - j, H - 1 - i, col, 0.5)

    cx = cy = W // 2
    for y in range(H):
        for x in range(W):
            if (x - cx) ** 2 + (y - cy) ** 2 <= 74 ** 2:
                pon(x, y, (255, 255, 255), 0.88)

    letras = [c for c in iniciales.upper() if c in FUENTE_5X7][:2]
    esc = 9
    ancho = len(letras) * 5 * esc + (len(letras) - 1) * esc
    x0 = cx - ancho // 2
    y0 = cy - (7 * esc) // 2
    color_txt = _mezcla(c1, (0, 0, 0), 0.25)
    for n, letra in enumerate(letras):
        for fila, bits in enumerate(FUENTE_5X7[letra]):
            for col_i, bit in enumerate(bits):
                if bit == "1":
                    for dy in range(esc):
                        for dx in range(esc):
                            pon(x0 + n * 6 * esc + col_i * esc + dx,
                                y0 + fila * esc + dy, color_txt, 1.0)

    crudo = b"".join(b"\x00" + bytes(px[y * W * 3:(y + 1) * W * 3])
                     for y in range(H))

    def chunk(tipo, datos):
        return (struct.pack(">I", len(datos)) + tipo + datos
                + struct.pack(">I", zlib.crc32(tipo + datos) & 0xFFFFFFFF))

    ihdr = struct.pack(">IIBBBBB", W, H, 8, 2, 0, 0, 0)
    png = (b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr)
           + chunk(b"IDAT", zlib.compress(crudo, 6)) + chunk(b"IEND", b""))
    with open(ruta, "wb") as f:
        f.write(png)


# ---------------------------------------------------------------------------
# Catálogos: nombres ficticios y los 12 temas de la comunidad
# ---------------------------------------------------------------------------
NOMBRES = [
    "Adriana", "Alejandro", "Alina", "Amalia", "Andrés", "Ania", "Armando",
    "Beatriz", "Bruno", "Camila", "Carlos", "Carmen", "Claudia", "Damián",
    "Daniela", "Dayana", "Diego", "Elena", "Ernesto", "Estela", "Fabián",
    "Fernanda", "Gabriel", "Gabriela", "Héctor", "Idania", "Ignacio",
    "Isabela", "Iván", "Javier", "Jessica", "Jorge Luis", "Josefa", "Juan",
    "Julia", "Karen", "Laura", "Leonardo", "Lidia", "Lorena", "Lucas",
    "Lucía", "Manuel", "Margarita", "María José", "Mariana", "Mario",
    "Marta", "Mateo", "Mayra", "Miguel", "Miriam", "Natalia", "Nelson",
    "Nuria", "Óscar", "Pablo", "Patricia", "Pedro", "Rafael", "Raquel",
    "Raúl", "Renata", "Ricardo", "Roberto", "Rocío", "Rodrigo", "Rosa",
    "Rubén", "Samuel", "Sandra", "Santiago", "Sara", "Sergio", "Silvia",
    "Simón", "Sofía", "Teresa", "Tomás", "Valentina", "Valeria", "Vanessa",
    "Verónica", "Víctor", "Vilma", "Viviana", "Yamila", "Yanet", "Yordanis",
    "Yuliet", "Yunior", "Yusimí", "Zulema", "Aitana", "Brunilda", "Ciro",
]
APELLIDOS = [
    "Acosta", "Aguilar", "Almeida", "Alonso", "Álvarez", "Arias", "Barrios",
    "Batista", "Bencomo", "Blanco", "Borges", "Cabrera", "Calderín",
    "Campos", "Cano", "Cardoso", "Carmona", "Carrillo", "Casas", "Castaño",
    "Castillo", "Céspedes", "Cobas", "Collazo", "Contreras", "Cordero",
    "Correa", "Cortés", "Cruz", "Cuesta", "Delgado", "Díaz", "Domínguez",
    "Duany", "Escobar", "Esparza", "Espinosa", "Estrada", "Falcón",
    "Fernández", "Ferrer", "Figueroa", "Fonseca", "Fuentes", "Galván",
    "Gamboa", "García", "Garay", "Garrido", "Gil", "Giménez", "Girón",
    "Godínez", "Gómez", "Góngora", "González", "Granados", "Guardado",
    "Guerra", "Guerrero", "Guillén", "Gutiérrez", "Heredia", "Hernández",
    "Herrera", "Hidalgo", "Horta", "Huerta", "Ibáñez", "Iglesias", "Izquierdo",
]

APERTURAS = [
    "Hoy quiero compartir algo con ustedes.",
    "Llevo días dándole vueltas a esto y por fin lo escribo.",
    "Pequeña reflexión de domingo:",
    "Esto me pasó hoy y me dejó pensando.",
    "Pregunta seria para la comunidad.",
    "Lo dejo por aquí, por si a alguien más le sirve.",
]
CIERRES = [
    "¿Ustedes qué opinan?",
    "Los leo en los comentarios.",
    "¿Les ha pasado algo parecido?",
    "Gracias por leer hasta aquí.",
    "Mañana sigo con la segunda parte.",
    "",
]

# Cada tema: nombre visible, cuenta oficial, intereses, personalidades
# (nombre del arquetipo + rasgo para la biografía), fragmentos originales,
# encuestas (pregunta + opciones) y comentarios de demostración.
TEMAS = [
    {
        "slug": "poesia", "nombre": "Amor y poesía", "oficial": "GYSTE Poesía",
        "intereses": ["poesía", "versos de amor", "literatura", "cartas", "haikus"],
        "personalidades": [
            ("Poeta de barrio", "escribo versos en libretas viejas y los regalo"),
            ("Lectora romántica", "colecciono cartas de amor de otros siglos"),
            ("Trovador aficionado", "pongo música a los poemas que me gustan"),
        ],
        "fragmentos": [
            "Te escribo sin prisa, como quien riega una planta: un poco cada día, con la certeza de que algo bueno va a crecer.",
            "El amor no siempre llega con trompetas; a veces llega en silencio, se sienta a tu lado y te alcanza un vaso de agua.",
            "Guardo tu nombre en el bolsillo de la camisa, justo sobre el corazón, para que aprenda el ritmo.",
            "Hay miradas que son poemas enteros y despedidas que no caben en ningún verso.",
            "Si el amor fuera una casa, el tuyo tendría las ventanas abiertas y café recién hecho.",
            "Aprendí que querer bien es también saber quedarse callado cuando el otro necesita silencio.",
        ],
        "encuestas": [
            ("¿Qué te enamora más?", ["Una mirada", "Una carta escrita a mano", "Una canción", "Un gesto cotidiano"]),
            ("¿Poesía clásica o contemporánea?", ["Clásica", "Contemporánea", "Las dos"]),
        ],
        "comentarios": [
            "Qué bonito, me llegó directo.",
            "Ese verso final es para enmarcarlo.",
            "Lo leí dos veces, gracias por compartirlo.",
            "Esto merecía ser lo primero que leo hoy.",
        ],
    },
    {
        "slug": "psicologia", "nombre": "Psicología", "oficial": "GYSTE Mente",
        "intereses": ["bienestar emocional", "hábitos", "autoestima", "mindfulness", "relaciones sanas"],
        "personalidades": [
            ("Estudiante de psicología", "comparto lo que voy aprendiendo, sin recetas mágicas"),
            ("Escucha paciente", "creo que casi todo mejora cuando alguien te escucha de verdad"),
            ("Aprendiz de hábitos", "pruebo rutinas pequeñas y cuento lo que funciona"),
        ],
        "fragmentos": [
            "Poner límites no es egoísmo: es la manera de cuidar la relación sin dejar de cuidarte a ti.",
            "La ansiedad suele ser una alarma, no un enemigo. Escucharla baja su volumen más que pelear con ella.",
            "Un hábito pequeño repetido vale más que un propósito enorme abandonado en febrero.",
            "Descansar también es productivo: el cerebro ordena lo vivido mientras duermes.",
            "No todo lo que sientes es un hecho. Nombrar la emoción es el primer paso para que no te arrastre.",
            "Pedir ayuda a tiempo es una habilidad, no una debilidad. Se entrena como cualquier otra.",
        ],
        "encuestas": [
            ("¿Qué haces cuando tienes un día gris?", ["Salir a caminar", "Hablar con alguien", "Escribir", "Descansar sin culpa"]),
            ("¿Te cuesta poner límites?", ["Mucho", "A veces", "Estoy aprendiendo", "Ya no"]),
        ],
        "comentarios": [
            "Necesitaba leer esto hoy, gracias.",
            "Lo de los límites me cuesta muchísimo, ¿algún consejo?",
            "Totalmente de acuerdo, lo comparto con mi hermana.",
            "Pequeños pasos, es verdad. Voy a intentarlo esta semana.",
        ],
    },
    {
        "slug": "espiritualidad", "nombre": "Espiritualidad", "oficial": "GYSTE Luz",
        "intereses": ["meditación", "gratitud", "paz interior", "respiración", "crecimiento personal"],
        "personalidades": [
            ("Meditadora madrugadora", "diez minutos de silencio antes de que amanezca"),
            ("Buscador tranquilo", "camino sin prisa y pregunto sin miedo"),
            ("Guardiana de rituales", "creo en los pequeños rituales que ordenan el alma"),
        ],
        "fragmentos": [
            "La gratitud no cambia lo que tienes; cambia la manera en que lo miras, y eso lo cambia todo.",
            "Meditar no es dejar la mente en blanco: es sentarse a mirar el río sin intentar detenerlo.",
            "Hay una paz que no depende de que todo salga bien, sino de respirar bien en medio de todo.",
            "Soltar no es perder. Soltar es dejar de cargar lo que ya cumplió su tiempo contigo.",
            "El silencio de la mañana guarda respuestas que el ruido del día no deja escuchar.",
            "Perdonar es un regalo que te haces a ti primero, aunque la carta lleve otro nombre.",
        ],
        "encuestas": [
            ("¿A qué hora meditas mejor?", ["Al amanecer", "Al mediodía", "Antes de dormir", "Todavía no medito"]),
            ("¿Qué te da más paz?", ["La naturaleza", "El silencio", "La música suave", "Estar con mi gente"]),
        ],
        "comentarios": [
            "Respiré hondo solo de leerlo. Gracias.",
            "Lo de soltar me costó años entenderlo.",
            "Paz para ti también, qué bonito mensaje.",
            "Voy a probar lo del silencio de la mañana.",
        ],
    },
    {
        "slug": "misterios", "nombre": "Misterios y extraterrestres", "oficial": "GYSTE Misterios",
        "intereses": ["ovnis", "enigmas históricos", "astronomía", "leyendas", "ciencia ficción"],
        "personalidades": [
            ("Cazador de enigmas", "distingo hechos de hipótesis y lo digo siempre"),
            ("Escéptico curioso", "no creo todo lo que veo, pero pregunto todo lo que puedo"),
            ("Vigía del cielo", "paso las noches mirando las estrellas con un termo de café"),
        ],
        "fragmentos": [
            "Hecho: en 1947 hubo un incidente en Roswell. Hipótesis: casi todo lo demás que se cuenta sobre él. Separar ambas cosas es el primer paso para investigar en serio.",
            "Las líneas de Nazca se ven completas solo desde el aire, siglos antes de que existieran aviones. ¿Cómo las diseñaron? La pregunta sigue abierta y eso es lo hermoso.",
            "El universo observable tiene unos 93 000 millones de años luz de diámetro. Que estemos solos sería, estadísticamente, el verdadero misterio.",
            "La señal «Wow!» de 1977 duró 72 segundos y nunca se repitió. Ni explicación confirmada ni visita confirmada: un enigma honesto.",
            "Antes de decir «fueron los extraterrestres», descartemos lo terrestre: globos, drones, fenómenos atmosféricos y errores de medición. El misterio que sobrevive a eso sí merece atención.",
            "El triángulo de las Bermudas tiene menos desapariciones porcentuales que otras rutas igual de transitadas. El mito vende más que el dato, pero el dato es el dato.",
        ],
        "encuestas": [
            ("¿Crees que hay vida inteligente fuera de la Tierra?", ["Sí, casi seguro", "Probablemente", "No lo creo", "No hay datos para saberlo"]),
            ("¿Qué misterio te quita el sueño?", ["Roswell", "Las pirámides", "El triángulo de las Bermudas", "La señal Wow!"]),
        ],
        "comentarios": [
            "Me encanta que separes hechos de hipótesis, así sí.",
            "Lo de la señal Wow! no lo conocía, voy a buscarlo.",
            "Escéptico pero curioso: me sumo a esta cuenta.",
            "¿Harás una segunda parte sobre Nazca?",
        ],
    },
    {
        "slug": "ciencia", "nombre": "Ciencia y tecnología", "oficial": "GYSTE Ciencia",
        "intereses": ["ciencia", "tecnología", "espacio", "innovación", "medio ambiente"],
        "personalidades": [
            ("Divulgador casero", "explico ciencia con ejemplos de cocina"),
            ("Técnico curioso", "desarmo cosas para entenderlas y a veces las arreglo"),
            ("Lectora de ciencia", "cada semana un artículo y mil preguntas"),
        ],
        "fragmentos": [
            "Tu cuerpo produce unos 25 millones de células nuevas cada segundo. Eres, literalmente, una obra en construcción permanente.",
            "La luz del Sol tarda unos 8 minutos en llegar a la Tierra: cuando miras el atardecer, ves el pasado cercano.",
            "Los pulpos tienen tres corazones y sangre azul. La evolución, a veces, parece estar probando ideas.",
            "Un rayo es cinco veces más caliente que la superficie del Sol. La atmósfera hace espectáculos que ningún laboratorio iguala.",
            "La miel bien guardada no caduca: se han encontrado tarros comestibles en tumbas de miles de años. Química y paciencia.",
            "El primer «bug» informático fue literal: una polilla encontrada en un relé en 1947. Quedó pegada en el cuaderno de bitácora.",
        ],
        "encuestas": [
            ("¿Qué avance te emociona más?", ["Exploración espacial", "Medicina", "Energía limpia", "Inteligencia artificial"]),
            ("¿Cómo prefieres aprender ciencia?", ["Vídeos cortos", "Artículos", "Experimentos en casa", "Podcasts"]),
        ],
        "comentarios": [
            "Lo del pulpo me voló la cabeza.",
            "Explicas de maravilla, sigue así.",
            "El dato de la miel lo comprobé una vez, ¡es cierto!",
            "¿Puedes explicar lo de la luz del Sol con un ejemplo?",
        ],
    },
    {
        "slug": "deportes", "nombre": "Deportes", "oficial": "GYSTE Deportes",
        "intereses": ["fútbol", "béisbol", "calistenia", "atletismo", "deporte en casa"],
        "personalidades": [
            ("Corredor de amaneceres", "cinco kilómetros antes del café, llueva o truene"),
            ("Hincha de corazón", "el deporte se vive mejor en familia"),
            ("Calisténico constante", "mi gimnasio es el parque del barrio"),
        ],
        "fragmentos": [
            "No necesitas el mejor equipamiento para empezar: necesitas empezar. Veinte minutos hoy valen más que dos horas «cuando tenga tiempo».",
            "La constancia le gana al talento casi siempre. El que aparece todos los días termina llegando más lejos.",
            "Estirar cinco minutos al despertar cambia el día entero. Pruébalo una semana y me cuentas.",
            "El deporte en equipo enseña algo que ningún libro da: confiar en otros bajo presión.",
            "Hoy completé mi primera serie de dominadas seguidas. Hace tres meses no hacía ni una. El progreso lento también es progreso.",
            "Caminar 8 000 pasos al día es la medicina más barata que existe: no necesita receta ni gimnasio.",
        ],
        "encuestas": [
            ("¿A qué hora entrenas?", ["Madrugada", "Mediodía", "Tarde", "Noche"]),
            ("¿Deporte favorito para ver?", ["Fútbol", "Béisbol", "Boxeo", "Atletismo"]),
        ],
        "comentarios": [
            "Eso de empezar sin equipamiento es la pura verdad.",
            "¡Felicidades por las dominadas! Yo voy por la segunda.",
            "Mañana empiezo con los 8 000 pasos, lo prometo aquí.",
            "La constancia, siempre la constancia.",
        ],
    },
    {
        "slug": "humor", "nombre": "Humor", "oficial": "GYSTE Risas",
        "intereses": ["humor", "anécdotas", "memes con cariño", "vida cotidiana", "refranes"],
        "personalidades": [
            ("Cuentachistes oficial", "si no te ríes, te devuelvo la sonrisa"),
            ("Coleccionista de anécdotas", "todo lo que me pasa termina en historia"),
            ("Optimista profesional", "busco el lado gracioso antes que el gris"),
        ],
        "fragmentos": [
            "Mi planta y yo tenemos un acuerdo: yo la riego cuando me acuerdo y ella sobrevive por puro orgullo.",
            "Dicen que el dinero no da la felicidad, pero llorar en una casa con aire acondicionado se llora más cómodo.",
            "Mi nivel de cocina es «pongo el agua para el café y se me olvida el café». Vamos mejorando: hoy solo se me olvidó la taza.",
            "El lunes y yo tenemos una relación complicada: él llega puntual y yo finjo que no lo conozco.",
            "Intenté hacer dieta, pero el refrigerador me miraba con esos ojos de «ábreme» y yo soy débil, muy débil.",
            "Mi gato tiene tres camas, dos rascadores y un reino. Yo tengo una silla. Él manda, yo pago el alquiler.",
        ],
        "encuestas": [
            ("¿Qué te hace reír sin falta?", ["Los niños", "Mi mascota", "Un buen chiste", "Mis propios errores"]),
            ("¿Humor de mañana o de noche?", ["Mañana, para arrancar", "Noche, para cerrar el día"]),
        ],
        "comentarios": [
            "Lo del gato es mi casa tal cual, jajaja.",
            "Me reí en voz alta en el autobús, gracias.",
            "Lo de la planta es un retrato de mi vida.",
            "Necesitaba esto hoy, de verdad.",
        ],
    },
    {
        "slug": "musica", "nombre": "Música", "oficial": "GYSTE Música",
        "intereses": ["música", "boleros", "guitarra", "conciertos", "playlists"],
        "personalidades": [
            ("Guitarrista de portal", "tres acordes y toda la sinceridad del mundo"),
            ("Melómana ecléctica", "del bolero al rock sin pedir permiso"),
            ("Cantante de ducha", "estrella consagrada en el baño de mi casa"),
        ],
        "fragmentos": [
            "Hay canciones que son lugares: suenan y de pronto estás otra vez en la cocina de tu abuela.",
            "Aprender un instrumento de adulto es más lento, pero cada acorde que sale limpio sabe a victoria doble.",
            "El bolero es la prueba de que con tres minutos y una guitarra se puede decir lo que un discurso no alcanza.",
            "Hice una lista para cocinar y otra para caminar: la música ordena el día mejor que una agenda.",
            "La música que compartes con alguien se queda viviendo en los dos, aunque pase el tiempo.",
            "Hoy escuché un disco entero sin mirar el teléfono. Recomiendo el experimento: dura lo que dura la felicidad.",
        ],
        "encuestas": [
            ("¿Qué escuchas para cocinar?", ["Boleros", "Salsa", "Rock", "De todo un poco"]),
            ("¿Tocas algún instrumento?", ["Guitarra", "Piano", "Percusión", "Solo la ducha"]),
        ],
        "comentarios": [
            "Lo de las canciones-lugar es exactamente así.",
            "¿Compartes esa lista para cocinar?",
            "Tres acordes y sinceridad: mi lema desde hoy.",
            "El experimento del disco entero lo hago este finde.",
        ],
    },
    {
        "slug": "naturaleza", "nombre": "Naturaleza", "oficial": "GYSTE Verde",
        "intereses": ["naturaleza", "jardinería", "animales", "mar", "fotografía de paisajes"],
        "personalidades": [
            ("Jardinera paciente", "mis tomates tardan, pero llegan"),
            ("Amante del mar", "el agua salada me ordena la cabeza"),
            ("Observador de aves", "conozco a los pájaros del barrio por su canto"),
        ],
        "fragmentos": [
            "Plantar algo y verlo crecer es la lección de paciencia más barata y más honesta que existe.",
            "El mar no resuelve tus problemas, pero te los ordena por tamaño real. Casi todo se ve más pequeño desde la orilla.",
            "Un árbol que plantas hoy dará sombra dentro de años a alguien que ni conoces. Hay pocas herencias mejores.",
            "Las abejas polinizan una de cada tres cucharadas que comemos. Cuidarlas es cuidarnos, sin poesía de por medio.",
            "Después de la lluvia, el campo huele a promesa. Los científicos lo llaman petricor; yo lo llamo «todo va a estar bien».",
            "Mi huerto me enseñó que apurar una planta no la hace crecer: la hace sufrir. Con las personas pasa igual.",
        ],
        "encuestas": [
            ("¿Mar o montaña?", ["Mar, siempre", "Montaña", "Depende del día"]),
            ("¿Tienes plantas en casa?", ["Un jardín entero", "Algunas macetas", "Lo intento", "Se me mueren todas"]),
        ],
        "comentarios": [
            "Lo del mar ordenando problemas es muy cierto.",
            "Mi huerto también es mi terapeuta, confirmo.",
            "Petricor: palabra nueva para mí, gracias.",
            "¿Consejos para que no se me mueran las plantas?",
        ],
    },
    {
        "slug": "cultura", "nombre": "Cultura cubana y española", "oficial": "GYSTE Cultura",
        "intereses": ["Cuba", "España", "tradiciones", "gastronomía", "historia compartida"],
        "personalidades": [
            ("Cronista de barrio", "guardo las historias que cuentan los abuelos"),
            ("Cocinera tradicional", "las recetas de mi familia no se miden, se heredan"),
            ("Puente entre orillas", "vivo con un pie en cada acento y los quiero a los dos"),
        ],
        "fragmentos": [
            "En Cuba el café se ofrece antes de preguntar el nombre; en España, la sobremesa se alarga como si el tiempo fuera gratis. Dos maneras de decir lo mismo: quédate un rato más.",
            "La Habana y Cádiz se miran como primas que se escriben poco pero se quieren mucho: el malecón y el puerto se parecen más de lo que creen.",
            "Un buen congrí no necesita traducción en ninguna orilla: frijoles, arroz y la abuela vigilando la olla.",
            "El son cubano viajó por el mundo y volvió convertido en mil músicas. Las raíces, cuando son fuertes, no temen viajar.",
            "Hay refranes que cruzan el Atlántico sin mojarse: «camarón que se duerme…» lo terminan igual en Vigo que en Santiago.",
            "La siesta española y el «descansito» cubano después del almuerzo son la misma sabiduría con distinto nombre: el cuerpo también vota.",
        ],
        "encuestas": [
            ("¿Café de mañana: cómo lo tomas?", ["Cargado y corto", "Con leche", "Colada cubana", "No tomo café"]),
            ("¿Qué plato te sabe a casa?", ["Congrí", "Tortilla española", "Ropa vieja", "Fabada"]),
        ],
        "comentarios": [
            "Lo de las dos orillas me emocionó, es mi vida misma.",
            "¡El congrí de mi abuela! Sin discusión.",
            "Cádiz y La Habana, primas: qué imagen tan bonita.",
            "En mi casa el refrán se termina igualito, jajaja.",
        ],
    },
    {
        "slug": "ia", "nombre": "Inteligencia artificial", "oficial": "GYSTE IA",
        "intereses": ["inteligencia artificial", "robótica", "futuro", "programación", "ética digital"],
        "personalidades": [
            ("Entusiasta prudente", "me fascina la IA y por eso mismo la miro con lupa"),
            ("Programador aprendiz", "cada día un error nuevo y una cosa aprendida"),
            ("Preguntón tecnológico", "quiero entender cómo funciona, no solo usarlo"),
        ],
        "fragmentos": [
            "Una inteligencia artificial no «sabe» como sabemos nosotros: encuentra patrones en montañas de ejemplos. Entender eso evita tanto el miedo como la fe ciega.",
            "La pregunta útil no es si la IA reemplazará a las personas, sino qué tareas conviene delegar y cuáles debemos seguir haciendo nosotros.",
            "Un modelo aprende de lo que le enseñan: si los ejemplos tienen sesgos, las respuestas también. La calidad de los datos es la calidad de la IA.",
            "Lo más impresionante de la IA actual no es que responda, sino que podamos conversar con ella en lenguaje normal. Eso cambia quién puede usar la tecnología.",
            "La IA generativa comete errores con mucha seguridad. Verificar sigue siendo trabajo humano, y de los importantes.",
            "Programar hoy es también aprender a pedir bien: describir un problema con claridad es la mitad de resolverlo.",
        ],
        "encuestas": [
            ("¿Cómo ves la IA?", ["Una aliada", "Una herramienta más", "Me preocupa", "Todavía no lo sé"]),
            ("¿Para qué la usarías primero?", ["Aprender", "Trabajar", "Crear", "Organizarme"]),
        ],
        "comentarios": [
            "Lo de «errores con mucha seguridad» es clave, gracias por decirlo.",
            "Ni miedo ni fe ciega: me quedo con esa frase.",
            "¿Recomiendas por dónde empezar a aprender?",
            "Conversar en lenguaje normal sí que lo cambia todo.",
        ],
    },
    {
        "slug": "curiosidades", "nombre": "Curiosidades internacionales", "oficial": "GYSTE Mundo",
        "intereses": ["curiosidades", "viajes", "idiomas", "costumbres del mundo", "geografía"],
        "personalidades": [
            ("Viajero de atlas", "recorro el mundo con el dedo sobre el mapa y la imaginación en marcha"),
            ("Cazadora de datos curiosos", "si es raro y es verdad, lo apunto"),
            ("Aprendiz de idiomas", "colecciono saludos en todas las lenguas que puedo"),
        ],
        "fragmentos": [
            "En Japón hay una isla donde los gatos superan en número a las personas. Se llama Aoshima y es, oficialmente, un paraíso con bigotes.",
            "Finlandia tiene casi un sauna por cada dos habitantes. Allí negociar en sauna es tan normal como en una oficina.",
            "La palabra «hola» tiene parientes en casi todo el planeta, pero en Hawái «aloha» significa también amor, paz y despedida: una palabra que abraza.",
            "En Suiza es ilegal tener un solo cobaya: la ley considera que necesitan compañía. La soledad también se legisla.",
            "El desierto del Sahara es casi tan grande como todo Estados Unidos. Cuando dicen «un grano de arena», hablan de unos nueve millones de kilómetros cuadrados de granos.",
            "Islandia no tiene ejército y sus habitantes leen más libros per cápita que casi ningún otro país. Cada quien defiende lo suyo.",
        ],
        "encuestas": [
            ("¿Qué país visitarías primero?", ["Japón", "Italia", "Islandia", "Brasil"]),
            ("¿Cuántos idiomas hablas?", ["Uno", "Dos", "Tres o más", "Estoy aprendiendo el segundo"]),
        ],
        "comentarios": [
            "¡La isla de los gatos! Anotada para mi lista de sueños.",
            "Lo de las cobayas en Suiza me parece precioso.",
            "Aloha es mi palabra favorita desde hoy.",
            "Sigue trayendo datos así, por favor.",
        ],
    },
]


# ---------------------------------------------------------------------------
# Generación de perfiles, contenido e interacciones
# ---------------------------------------------------------------------------
FEMENINOS = {
    "Adriana", "Alina", "Amalia", "Ania", "Beatriz", "Camila", "Carmen",
    "Claudia", "Daniela", "Dayana", "Elena", "Estela", "Fernanda",
    "Gabriela", "Idania", "Isabela", "Jessica", "Josefa", "Julia", "Karen",
    "Laura", "Lidia", "Lorena", "Lucía", "Margarita", "María José",
    "Mariana", "Marta", "Mayra", "Miriam", "Natalia", "Nuria", "Patricia",
    "Raquel", "Renata", "Rocío", "Rosa", "Sandra", "Sara", "Silvia",
    "Sofía", "Teresa", "Valentina", "Valeria", "Vanessa", "Verónica",
    "Vilma", "Viviana", "Yamila", "Yanet", "Yuliet", "Yusimí", "Zulema",
    "Aitana", "Brunilda",
}
RASGOS_F = [
    "long dark brown hair", "curly black hair", "straight auburn hair",
    "short wavy chestnut hair", "long black hair with soft waves",
    "shoulder-length brown hair", "dark hair in a low ponytail",
    "curly dark hair", "honey-brown wavy hair", "black hair with bangs",
]
RASGOS_M = [
    "short dark hair and a trimmed beard", "short black hair, clean-shaven",
    "wavy dark hair and light stubble", "short grey-flecked hair",
    "buzz-cut dark hair", "medium-length brown hair",
    "short curly black hair and a moustache", "receding dark hair and glasses",
    "short dark hair and a full beard", "wavy chestnut hair, clean-shaven",
]
PRESENTACIONES = [
    "wearing a casual linen shirt", "wearing a plain cotton t-shirt",
    "wearing a light denim jacket", "wearing a knitted sweater",
    "wearing a simple blouse", "wearing a sporty polo shirt",
    "wearing a classic buttoned shirt", "wearing a soft cardigan",
]
ORIGENES = ["Cuban", "Spanish", "Latin American", "Spanish", "Cuban"]


def iniciales(nombre):
    partes = nombre.replace(".", " ").split()
    letras = ""
    for p in partes[:2]:
        for c in unicodedata.normalize("NFKD", p):
            if c.isalpha() and not unicodedata.combining(c):
                letras += c.upper()
                break
    return letras[:2]


def construir_perfiles():
    perfiles = []
    # 12 cuentas oficiales temáticas (institucionales: avatar gráfico de
    # marca, no una cara: no representan a una persona).
    for tema in TEMAS:
        username = "gyste." + tema["slug"]
        perfiles.append({
            "id": uid("perfil:" + username),
            "username": username,
            "display_name": tema["oficial"],
            "tipo": "oficial",
            "tema": tema["slug"],
            "tema_nombre": tema["nombre"],
            "biografia": ("Cuenta temática oficial de GYSTE dedicada a "
                          + tema["nombre"].lower()
                          + ". Contenido de demostración de la comunidad inicial."),
            "intereses": tema["intereses"],
            "personalidad": "Cuenta oficial temática",
            "sexo": None, "edad": None,
            "is_demo": True,
        })
    # 88 perfiles personales ficticios, repartidos entre los 12 temas.
    usados = set()
    combos = [(n, a) for n in NOMBRES for a in APELLIDOS]
    random.shuffle(combos)
    i = 0
    for n in range(88):
        tema = TEMAS[n % len(TEMAS)]
        nombre, apellido = combos[i]
        i += 1
        while (nombre, apellido) in usados:
            nombre, apellido = combos[i]
            i += 1
        usados.add((nombre, apellido))
        base_user = slug(nombre + " " + apellido).replace(" ", ".")
        username = base_user
        suf = 2
        existentes = {p["username"] for p in perfiles}
        while username in existentes:
            username = base_user + str(suf)
            suf += 1
        arquetipo, rasgo = tema["personalidades"][n % len(tema["personalidades"])]
        intereses = random.sample(tema["intereses"], k=min(3, len(tema["intereses"])))
        otro_tema = random.choice([t for t in TEMAS if t is not tema])
        intereses.append(random.choice(otro_tema["intereses"]))
        sexo = "F" if nombre in FEMENINOS else "M"
        edad = random.randint(19, 67)
        perfiles.append({
            "id": uid("perfil:" + username),
            "username": username,
            "display_name": nombre + " " + apellido,
            "tipo": "personal",
            "tema": tema["slug"],
            "tema_nombre": tema["nombre"],
            "biografia": (rasgo.capitalize() + ". Me interesan "
                          + ", ".join(intereses[:3]) + "."),
            "intereses": intereses,
            "personalidad": arquetipo,
            "sexo": sexo, "edad": edad,
            "is_demo": True,
        })
    return perfiles


def prompt_foto(perfil):
    """Prompt de retrato fotorrealista coherente con el perfil."""
    rng = random.Random(perfil["username"])
    if perfil["sexo"] == "F":
        quien = "woman"
        rasgo = rng.choice(RASGOS_F)
    else:
        quien = "man"
        rasgo = rng.choice(RASGOS_M)
    origen = rng.choice(ORIGENES)
    present = rng.choice(PRESENTACIONES)
    return (
        "Photorealistic head-and-shoulders portrait photograph of a fictional "
        + origen + " " + quien + ", " + str(perfil["edad"]) + " years old, "
        + rasgo + ", " + present + ", gentle natural smile, soft daylight, "
        "plain warm neutral background, looking at the camera, natural skin "
        "texture, shot on a smartphone, vertical portrait. The person does "
        "not exist; fully AI-generated face, not a real person, not a celebrity."
    )


def construir_publicaciones(perfiles):
    por_tema = {}
    for p in perfiles:
        por_tema.setdefault(p["tema"], []).append(p)
    temas = {t["slug"]: t for t in TEMAS}
    usadas = set()
    pubs = []

    def texto_unico(tema, perfil):
        for _ in range(60):
            frag = random.choice(tema["fragmentos"])
            estilo = random.random()
            if estilo < 0.45:
                txt = (random.choice(APERTURAS) + " " + frag + " "
                       + random.choice(CIERRES)).strip()
            elif estilo < 0.75:
                txt = (frag + " " + random.choice(CIERRES)).strip()
            else:
                inter = random.choice(perfil["intereses"])
                txt = ("Entre " + inter + " y lo que voy viviendo, hoy me "
                       "quedo con esto: " + frag[0].lower() + frag[1:])
            if txt not in usadas:
                usadas.add(txt)
                return txt
        # Último recurso garantizado único: fragmento con cierre numerado
        # por perfil (no debería ocurrir con 216+ combinaciones por tema).
        frag = random.choice(tema["fragmentos"])
        txt = frag + " — " + perfil["display_name"]
        usadas.add(txt)
        return txt

    contador = 0
    for p in perfiles:
        tema = temas[p["tema"]]
        n_pubs = 4 if p["tipo"] == "oficial" else (3 if random.random() < 0.6 else 2)
        for _ in range(n_pubs):
            contador += 1
            fecha = FECHA_BASE - timedelta(hours=random.randint(2, 240),
                                           minutes=random.randint(0, 59))
            pubs.append({
                "id": uid("post:" + p["username"] + ":" + str(contador)),
                "author_id": p["id"],
                "author_username": p["username"],
                "tema": p["tema"],
                "content": texto_unico(tema, p),
                "created_at": fecha.isoformat(),
                "is_demo": True,
            })
    return pubs


def construir_historias(perfiles):
    por_tema = {}
    for p in perfiles:
        por_tema.setdefault(p["tema"], []).append(p)
    historias = []
    n = 0
    for tema in TEMAS:
        autores = por_tema[tema["slug"]]
        for k, (pregunta, opciones) in enumerate(tema["encuestas"]):
            n += 1
            autor = autores[(n + k) % len(autores)]
            # FECHAS RELATIVAS (corrección 2026-12-09): las historias
            # caducan a las 24 h, así que NO llevan fechas absolutas:
            # con FECHA_BASE fija nacían ya caducadas al cargar la
            # semilla días después. Ahora cada historia lleva su
            # desfase respecto al instante de inserción
            # (creada_hace_horas, 1..20) y su vida (duracion_horas=24);
            # quien cargue la semilla calcula
            #   created_at = instante_de_insercion - creada_hace_horas
            #   expires_at = created_at + duracion_horas
            # y la historia nace SIEMPRE fresca, se cargue cuando se
            # cargue. El sorteo es el mismo de antes (randint(1, 20))
            # para no alterar el resto del conjunto de datos.
            hace_horas = random.randint(1, 20)
            total_votos = random.randint(15, 60)
            cortes = sorted(random.sample(range(1, total_votos),
                                            len(opciones) - 1))
            votos, prev = [], 0
            for c in cortes + [total_votos]:
                votos.append(c - prev)
                prev = c
            historias.append({
                "id": uid("historia:" + str(n)),
                "author_id": autor["id"],
                "author_username": autor["username"],
                "tema": tema["slug"],
                "texto": "Pregunta del día en " + tema["nombre"] + ": " + pregunta,
                "encuesta": {
                    "pregunta": pregunta,
                    "opciones": opciones,
                    "votos_demo": votos,
                },
                "creada_hace_horas": hace_horas,
                "duracion_horas": 24,
                "is_demo": True,
            })
    return historias


def construir_interacciones(perfiles, pubs):
    por_tema = {}
    for p in perfiles:
        por_tema.setdefault(p["tema"], []).append(p)
    temas = {t["slug"]: t for t in TEMAS}
    por_id = {p["id"]: p for p in perfiles}
    comentarios, likes, reacciones = [], [], []
    nc = 0
    for pub in pubs:
        autor = por_id[pub["author_id"]]
        candidatos = [p for p in por_tema[pub["tema"]] if p["id"] != pub["author_id"]]
        # Comentarios de demostración entre perfiles
        if random.random() < 0.85:
            for _ in range(random.randint(1, 3)):
                c = random.choice(candidatos)
                nc += 1
                comentarios.append({
                    "id": uid("comentario:" + str(nc)),
                    "post_id": pub["id"],
                    "author_id": c["id"],
                    "author_username": c["username"],
                    "content": random.choice(temas[pub["tema"]]["comentarios"]),
                    "is_demo": True,
                })
        # Likes entre perfiles (mayoría del mismo tema + algo cruzado)
        n_likes = random.randint(4, 16)
        pool = candidatos + random.sample(perfiles, k=min(6, len(perfiles)))
        vistos = set()
        for p in random.sample(pool, k=min(n_likes, len(pool))):
            if p["id"] in vistos or p["id"] == pub["author_id"]:
                continue
            vistos.add(p["id"])
            likes.append({"post_id": pub["id"], "user_id": p["id"],
                          "is_demo": True})
            if random.random() < 0.45:
                reacciones.append({
                    "post_id": pub["id"], "user_id": p["id"],
                    "tipo": random.choice(["me_encanta", "me_gusta",
                                           "me_sorprende", "me_emociona"]),
                    "is_demo": True,
                })
    # Seguidores: cada personal sigue a su oficial, a pares de su tema y a
    # algún oficial ajeno; los oficiales se siguen entre sí y a algunos
    # personales de su tema.
    seguidores = []
    pares_vistos = set()

    def sigue(a, b):
        if a["id"] == b["id"] or (a["id"], b["id"]) in pares_vistos:
            return
        pares_vistos.add((a["id"], b["id"]))
        seguidores.append({"follower_id": a["id"], "followed_id": b["id"],
                           "is_demo": True})

    oficiales = {p["tema"]: p for p in perfiles if p["tipo"] == "oficial"}
    for p in perfiles:
        if p["tipo"] == "personal":
            sigue(p, oficiales[p["tema"]])
            pares = [x for x in por_tema[p["tema"]] if x["tipo"] == "personal"]
            for x in random.sample(pares, k=min(random.randint(4, 9), len(pares))):
                sigue(p, x)
            for t in random.sample(list(oficiales.values()),
                                   k=random.randint(1, 3)):
                sigue(p, t)
        else:
            for x in random.sample([q for q in por_tema[p["tema"]]
                                    if q["tipo"] == "personal"], k=5):
                sigue(p, x)
            for t in random.sample(list(oficiales.values()), k=3):
                sigue(p, t)
    return comentarios, likes, reacciones, seguidores


def esc_sql(texto):
    return "'" + texto.replace("'", "''") + "'"


def generar_sql(perfiles, pubs, seguidores):
    L = []
    L.append("-- SEMILLA SOCIAL GYSTE — inserción idempotente de la comunidad")
    L.append("-- de demostración. Generado por generar_semilla.py; NO ejecutar")
    L.append("-- sin la revisión de ChatGPT (ver DISENO.md, SUPOSICIONES).")
    L.append("-- Todo lo insertado lleva is_demo = true. Re-ejecutar este")
    L.append("-- archivo no duplica filas (ON CONFLICT DO NOTHING).")
    L.append("")
    L.append("-- 1) Migración aditiva (SUPOSICIÓN A CONFIRMAR: nombres de")
    L.append("--    tabla/columna según el modelo auditado; columnas nuevas")
    L.append("--    con DEFAULT false: los usuarios reales quedan en false).")
    L.append("ALTER TABLE gyste_profiles ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;")
    L.append("ALTER TABLE posts ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;")
    L.append("ALTER TABLE gyste_follows ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;")
    L.append("ALTER TABLE gyste_stories ADD COLUMN IF NOT EXISTS is_demo boolean NOT NULL DEFAULT false;")
    L.append("")
    L.append("-- 2) Perfiles (SUPOSICIÓN: gyste_profiles(user_id, display_name,")
    L.append("--    username, avatar_url) según el contrato auditado en push;")
    L.append("--    avatar_url es una ruta lógica 'demo-avatars/<usuario>.jpg'")
    L.append("--    que ChatGPT debe mapear al bucket real).")
    for p in perfiles:
        avatar = "demo-avatars/" + p["username"].replace(".", "_") + ".jpg"
        L.append("INSERT INTO gyste_profiles (user_id, display_name, username, avatar_url, is_demo) VALUES ("
                 + esc_sql(p["id"]) + ", " + esc_sql(p["display_name"]) + ", "
                 + esc_sql(p["username"]) + ", " + esc_sql(avatar)
                 + ", true) ON CONFLICT (user_id) DO NOTHING;")
    L.append("")
    L.append("-- 3) Publicaciones (SUPOSICIÓN: posts(id, user_id, content,")
    L.append("--    audience) según POST_COLUMNS auditado; audience='public').")
    for pub in pubs:
        L.append("INSERT INTO posts (id, user_id, content, audience, created_at, is_demo) VALUES ("
                 + esc_sql(pub["id"]) + ", " + esc_sql(pub["author_id"]) + ", "
                 + esc_sql(pub["content"]) + ", 'public', "
                 + esc_sql(pub["created_at"]) + ", true) ON CONFLICT (id) DO NOTHING;")
    L.append("")
    L.append("-- 4) Seguidores entre perfiles demo (gyste_follows auditado).")
    for s in seguidores:
        L.append("INSERT INTO gyste_follows (follower_id, followed_id, is_demo) VALUES ("
                 + esc_sql(s["follower_id"]) + ", " + esc_sql(s["followed_id"])
                 + ", true) ON CONFLICT DO NOTHING;")
    L.append("")
    L.append("-- 5) Historias con encuesta, comentarios, likes y reacciones:")
    L.append("--    viajan en datos/semilla.json. Sus tablas exactas dependen")
    L.append("--    del SQL de encuestas r105 y del modelo de comentarios")
    L.append("--    auditado: SUPOSICIÓN A CONFIRMAR antes de escribir su SQL.")
    L.append("--    Ninguna fila demo debe insertarse sin is_demo=true o sin")
    L.append("--    pertenecer a un autor demo verificable.")
    L.append("--    FECHAS DE LAS HISTORIAS (corrección 2026-12-09): en el JSON")
    L.append("--    NO llevan created_at/expires_at absolutos (caducaban a las")
    L.append("--    24 h de su fecha fija). Llevan creada_hace_horas (1..20) y")
    L.append("--    duracion_horas (24). Al insertar, calcular:")
    L.append("--      created_at = now() - (creada_hace_horas || ' hours')::interval")
    L.append("--      expires_at = created_at + (duracion_horas || ' hours')::interval")
    L.append("--    Así ninguna historia nace caducada, se cargue cuando se cargue.")
    return "\n".join(L) + "\n"


def main():
    perfiles = construir_perfiles()
    pubs = construir_publicaciones(perfiles)
    historias = construir_historias(perfiles)
    comentarios, likes, reacciones, seguidores = construir_interacciones(perfiles, pubs)

    # Avatares gráficos de reserva para los 100 perfiles.
    dir_graficos = os.path.join(BASE, "avatars-graficos")
    os.makedirs(dir_graficos, exist_ok=True)
    for p in perfiles:
        nombre_arch = p["username"].replace(".", "_") + ".png"
        generar_avatar(os.path.join(dir_graficos, nombre_arch),
                       iniciales(p["display_name"]), p["username"])
        p["avatar_grafico"] = "avatars-graficos/" + nombre_arch
        # Si la cara fotorrealista del perfil ya existe en disco, es su
        # avatar principal; el gráfico queda como respaldo. Así,
        # regenerar los datos nunca revierte ese estado.
        cara = "avatares/" + p["username"].replace(".", "_") + ".jpg"
        if p["tipo"] == "personal" and os.path.exists(
                os.path.join(BASE, cara)):
            p["avatar"] = cara
            p["avatar_tipo"] = "foto_ia_inexistente"
        else:
            p["avatar"] = p["avatar_grafico"]
            p["avatar_tipo"] = "grafico_codigo"

    # Prompts de caras fotorrealistas para los 88 perfiles personales.
    # «generado» refleja la realidad del disco (si el JPG ya existe),
    # para que regenerar los datos nunca pierda ese estado.
    foto = []
    for p in perfiles:
        if p["tipo"] == "personal":
            archivo = "avatares/" + p["username"].replace(".", "_") + ".jpg"
            foto.append({
                "username": p["username"],
                "display_name": p["display_name"],
                "sexo": p["sexo"], "edad": p["edad"],
                "archivo": archivo,
                "prompt": prompt_foto(p),
                "generado": os.path.exists(os.path.join(BASE, archivo)),
            })

    datos = {
        "sistema": "SEMILLA SOCIAL GYSTE",
        "version": 1,
        "generado_con": "generar_semilla.py (biblioteca estándar, semilla 20261209)",
        "nota": ("Todos los perfiles, contenidos e interacciones de este "
                 "archivo son de demostración (is_demo=true) y deben "
                 "distinguirse siempre de la actividad de usuarios reales."),
        "historias_fechas": ("Las historias NO llevan fechas absolutas: "
                 "cada una trae creada_hace_horas (desfase respecto al "
                 "instante de inserción) y duracion_horas (24). Al "
                 "cargar la semilla: created_at = instante_insercion - "
                 "creada_hace_horas; expires_at = created_at + "
                 "duracion_horas. Así ninguna historia nace caducada."),
        "perfiles": perfiles,
        "publicaciones": pubs,
        "historias": historias,
        "comentarios": comentarios,
        "likes": likes,
        "reacciones": reacciones,
        "seguidores": seguidores,
    }
    dir_datos = os.path.join(BASE, "datos")
    os.makedirs(dir_datos, exist_ok=True)
    with open(os.path.join(dir_datos, "semilla.json"), "w", encoding="utf-8") as f:
        json.dump(datos, f, ensure_ascii=False, indent=1)
    with open(os.path.join(dir_datos, "perfiles_foto.json"), "w", encoding="utf-8") as f:
        json.dump(foto, f, ensure_ascii=False, indent=1)
    with open(os.path.join(dir_datos, "semilla.sql"), "w", encoding="utf-8") as f:
        f.write(generar_sql(perfiles, pubs, seguidores))

    por_tema = {}
    for p in perfiles:
        if p["tipo"] == "personal":
            por_tema[p["tema"]] = por_tema.get(p["tema"], 0) + 1
    posts_por_tema = {}
    for pub in pubs:
        posts_por_tema[pub["tema"]] = posts_por_tema.get(pub["tema"], 0) + 1
    textos_unicos = len({pub["content"] for pub in pubs})
    print("Perfiles: %d (oficiales %d, personales %d)" % (
        len(perfiles),
        sum(1 for p in perfiles if p["tipo"] == "oficial"),
        sum(1 for p in perfiles if p["tipo"] == "personal")))
    print("Personales por tema:", por_tema)
    print("Publicaciones: %d (textos únicos: %d)" % (len(pubs), textos_unicos))
    print("Publicaciones por tema:", posts_por_tema)
    print("Historias con encuesta:", len(historias))
    print("Comentarios:", len(comentarios), "| Likes:", len(likes),
          "| Reacciones:", len(reacciones), "| Seguidores:", len(seguidores))
    print("Prompts de foto preparados:", len(foto))


if __name__ == "__main__":
    main()
