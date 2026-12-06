import axiosInstance from '../utils/axios';
import { createInvoiceService } from './apiFactory';

export default createInvoiceService(axiosInstance);
