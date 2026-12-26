import { qualityOf, type QualityReport } from '../uml/quality.js';
import { readUmlModel } from './umlModelService.js';

class QualityService {
  async getQualityReport(packagePath?: string): Promise<QualityReport> {
    return qualityOf(await readUmlModel(), packagePath);
  }
}

export const qualityService = new QualityService();
