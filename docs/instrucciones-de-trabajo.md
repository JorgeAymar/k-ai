# Instrucciones de trabajo (para quien programe con asistentes de IA)

1. **Resolver siempre con varios agentes en paralelo.** Cada tarea no trivial se reparte entre agentes con áreas de archivos distintas.
2. **Un solo agente ejecuta Playwright a la vez.** La limpieza final de la suite borra todos los usuarios de prueba `e2e-*`.
3. **No editar código mientras corre una suite** contra el servidor de desarrollo: la recarga en caliente altera los resultados.
4. **Verificar siempre el resultado integrado** (`tsc`, Jest, suite funcional) antes de dar algo por terminado: los agentes escriben pero no siempre ejecutan.
5. **Sin secretos en el repositorio**: nada de `.env`, claves, IP, puerto SSH ni correos reales. El repositorio es público.
6. **Producción**: respaldo antes de tocar, migraciones aditivas, despliegue azul-verde sin cortes (`scripts/deploy-bluegreen.sh`), y solo con autorización explícita.
7. Responder en español y mantener los documentos en español, salvo el `README.md` raíz.
