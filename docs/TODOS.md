Necesitamos implementar autenticacion en nuestra app

- No habra opcion para registrarse, yo creare los usuarios en la bd.
- anteriormente habia una pantalla de inicio de sesion, pero se quito momentaneamente (aun esta encodigo). Debe volver a salir.
- Se debe agregar politicas rls para que solo los usuarios autenticados puedan acceder a las tablas y metodos del sistema.

Estamos usando neon como backend. 
Debe ser una autenticacion simple, nada de enviar codigos de verificacion o algo, solo iniciar sesion y mantener guardada la sesion.

npm run create-user --prefix backend -- "Luis" "develop.luismunguia@gmail.com" "plux1234" admin
