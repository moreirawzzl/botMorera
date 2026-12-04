const game=require('../../arquivos/js/paneleiro-pets')
module.exports={name:'aguapet',description:"Dê água ao seu pet.",aliases:['daraguapet','beberpet'],execute:c=>game.execute(c,'drink')}
