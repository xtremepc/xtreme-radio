// Il preload è in sandbox: può richiedere solo 'electron'.
const { contextBridge } = require('electron');

// La pagina vede solo window.xr. I task successivi aggiungono qui i metodi.
contextBridge.exposeInMainWorld('xr', {});
