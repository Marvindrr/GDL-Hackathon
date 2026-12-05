export type NivelRiesgo =
  | "muy_alto"
  | "alto"
  | "moderado"
  | "bajo"
  | "desconocido";
  
  
// Representación de una zona devuelta por Flask.
export type ZonaRiesgoMapa = {

  // Identificador utilizado por React.
  id: string;

  // Identificador real de PostgreSQL.
  id_zona: number;

  // Municipio asociado a la zona.
  id_municipio: number;
  municipio: string;

  // Nombre y coordenadas geográficas.
  nombre: string;
  latitud: number;
  longitud: number;

  // Indicador base almacenado en la base de datos.
  riesgo: number;
  nivel_riesgo: NivelRiesgo;

  // Propiedades visuales del mapa.
  color: "red" | "orange" | "yellow" | "green";
  radio: number;

  // Fuente de consulta.
  fuente_datos: string;

  // Indica si el valor cuenta con una metodología de verificación documentada.
  riesgo_verificado: boolean;

};

export type MapaCamara = {
  id: string;
  nombre: string;
  zona?: string;
  activa: boolean;
  latitud: number;
  longitud: number;
};

export type PuntoMapa = {
  lat: number;
  lng: number;
};

export type InstruccionRutaEscape = {
  texto: string;
};

export type RutaEscapeMapa = {
  id: number;
  color: string;
  distancia: number;
  duracion: number;
  instrucciones: InstruccionRutaEscape[];
};