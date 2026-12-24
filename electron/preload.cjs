const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('threadflow', {
  teliAdminNotifications:()=>ipcRenderer.invoke('teli-admin-notifications'),teliAdminNotificationViewed:id=>ipcRenderer.invoke('teli-admin-notification-viewed',id),
  teliAdminUpdate: () => ipcRenderer.invoke('teli-admin-update'),
  teliAdminUpdateShown: id => ipcRenderer.invoke('teli-admin-update-shown', id),
  teliAdminUpdateDownload: id => ipcRenderer.invoke('teli-admin-update-download', id),
  teliAdminStatus: () => ipcRenderer.invoke('teli-admin-status'),
  teliAdminRegister: input => ipcRenderer.invoke('teli-admin-register', input),
  teliAdminSync: () => ipcRenderer.invoke('teli-admin-sync'),
  garmentSmsRequest: (endpoint,options) => ipcRenderer.invoke('garment-sms-request',endpoint,options),
  savePdf: () => ipcRenderer.invoke('save-pdf'),
  sharePdfWhatsApp: (payload) => ipcRenderer.invoke('share-pdf-whatsapp', payload),
  garmentCloudRequest: (endpoint,options) => ipcRenderer.invoke('garment-cloud-request',endpoint,options),
  garmentCloudSnapshot: () => ipcRenderer.invoke('garment-cloud-snapshot'),
  publishGarmentTypes: types => ipcRenderer.invoke('garment-catalog-publish',types),
  syncGarmentBusinessName: name => ipcRenderer.invoke('garment-business-name',name),
  exportGarmentBusiness: () => ipcRenderer.invoke('garment-business-export'),
  resetGarmentBusiness: businessName => ipcRenderer.invoke('garment-business-reset',businessName),
  importGarmentBusiness: () => ipcRenderer.invoke('garment-business-import'),
});
